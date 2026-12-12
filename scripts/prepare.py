"""Prepare the Hack for Hearts synthetic research extract using only Python's standard library."""
import argparse
import csv
import hashlib
import io
import json
import math
import os
import sys
import tempfile
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path, PurePosixPath
from statistics import median
from typing import NamedTuple, Optional

ROOT = Path(__file__).resolve().parents[1]
REFERENCE_SHA = '33bcd6500f317588bf2c1e98bb2a964fa1b4b4957320ff3757b4e5b11f4cdc8a'
# SHA-256 of the filename-to-digest mapping for the ten inputs read from that release.
REFERENCE_INPUT_FINGERPRINT = 'a116c00dec42282561c66149df122a6debe2f1154d3517b41a8c04b7b3be6e71'
SCHEMAS = {
    'regions': 'region_id jurisdiction health_region',
    'communities': 'community_id community_name clinic_name region_id in_gas_trial poct_start_date population',
    'gas_visits': 'visit_id community_id visit_date eligible_for_poct_trial',
    'gas_tests': 'test_id visit_id test_type sample_collection_date collected_according_to_protocol result_1 result_2_if_repeat result_turnaround_hours sample_sent_to_lab lab_culture_result',
    'gas_treatment': 'treatment_id visit_id treated_for_gas_skin_infection treatment_date days_to_treatment referred_for_follow_up',
    'gas_outcomes': 'outcome_id visit_id follow_up_completed comments',
    'gas_poct_runs': 'run_id test_id visit_id run_sequence interpretation analysis_datetime_utc',
    'arf_episodes': 'episode_id preceding_gas_visit_id onset_date',
}
RESULTS = {'': 0, 'Strep A detected': 1, 'Strep A not detected': 2, 'Assay Invalid. Repeat Assay.': 3,
           'Strep A Indeterminate. Repeat Assay.': 4, 'Error Assay Aborted.': 5}
RUN_RESULTS = {'Detected': 1, 'Not Detected': 2, 'Invalid': 3, 'Indeterminate': 4, 'Aborted': 5}
REFERENCE = {
    'visits': 12567, 'eligibleVisits': 11509, 'tests': 11509, 'treatmentRows': 11509,
    'start': '2023-01-01', 'end': '2025-12-15', 'sites': 43, 'rolloutSites': 38, 'neverSites': 5,
    'poctTests': 5922, 'labTests': 5587, 'poctMedianHours': .7, 'labMedianHours': 84,
    'poctFirstPositive': 2419, 'labFirstPositive': 2361, 'poctSameDay': 1596, 'labSameDay': 731,
    'poctValidFirst': 5644, 'poctValidFinal': 5892, 'poctFinalPositive': 2524, 'runs': 6200,
    'repeats': 278, 'recovered': 248, 'unresolved': 30, 'invalidRuns': 159, 'indeterminateRuns': 84,
    'abortedRuns': 65, 'deviations': 649, 'poctNotSent': 4089, 'poctSent': 1833, 'sentButBlank': 0,
    'comparable': 1803, 'agree': 1746, 'discordant': 57, 'linkedEpisodes': 49, 'positiveLinks': 48,
    'decSites': 5, 'controlSites': 5, 'rolloutBefore': [48, 185], 'rolloutAfter': [125, 188],
    'controlBefore': [63, 211], 'controlAfter': [71, 216], 'differencePp': 37.53,
}
FOLLOW_UP_FIELDS = ('tested', 'noReferral', 'referred', 'complete', 'incomplete', 'blankComments', 'treated')
for scope, values in {
    'followUpFull': (11509, 7624, 3885, 2699, 1186, 1098, 995),
    'followUpPoCT': (5922, 3895, 2027, 1427, 600, 558, 510),
    'followUpLaboratory': (5587, 3729, 1858, 1272, 586, 540, 485),
    'followUpR07October': (15, 10, 5, 2, 3, 3, 3),
    'followUpR07November': (29, 13, 16, 13, 3, 3, 3),
    'followUpR07BothMonths': (44, 23, 21, 15, 6, 6, 6),
    'followUpR07BothMonthsLaboratory': (0, 0, 0, 0, 0, 0, 0),
}.items():
    REFERENCE[scope] = dict(zip(FOLLOW_UP_FIELDS, values))
REFERENCE['completionNoAlone'] = 8810

UNKNOWN, NO, YES, CONFLICT = range(4)


def status_flag(value):
    return {'Yes': YES, 'No': NO}.get(value.strip(), UNKNOWN)


# Field order is the versioned wire format consumed by src/official/model.ts.
class TestRow(NamedTuple):
    date: str
    visit_date_override: Optional[str]
    site: str
    poct: int
    first: int
    repeat: int
    culture: int
    sent: int
    hours: Optional[float]
    treatment: int  # 0 unavailable, 1 No, 2 Yes
    days: Optional[int]
    deviation: int
    runs: int
    invalid: int
    indeterminate: int
    aborted: int
    links: int
    referral: int
    completion: int
    has_outcome_comment: bool


def sha(blob):
    return hashlib.sha256(blob).hexdigest()


def discover(root):
    """Read allowlisted members in memory. No extraction and no raw public files."""
    filenames = [f'{table}.csv' for table in SCHEMAS] + ['data_dictionary.csv', 'README_POCT_HL7.md']
    candidates = []
    for base in (root / 'data', root / 'strep-a-synthetic' / 'data'):
        if base.is_dir():
            files = {name: (base / name).read_bytes() for name in filenames}
            candidates.append((str(base.relative_to(root)), files))
    archive = root / 'strep-a-synthetic.zip'
    archive_sha = None
    if archive.exists():
        archive_sha = sha(archive.read_bytes())
        with zipfile.ZipFile(archive) as z:
            names = z.namelist()
            if len(names) != len(set(names)):
                raise ValueError('Duplicate archive member names.')
            if any(PurePosixPath(n).is_absolute() or '..' in PurePosixPath(n).parts or '\\' in n for n in names):
                raise ValueError('The archive contains an unsafe path.')
            prefix = next((p for p in ('strep-a-synthetic/data/', 'data/') if p + 'gas_tests.csv' in names), None)
            if prefix is None:
                raise ValueError('Official data directory is absent from the archive.')
            candidates.append((archive.name, {name: z.read(prefix + name) for name in filenames}))
    if not candidates:
        raise ValueError('Restore the bundled data/ directory or place strep-a-synthetic.zip at the repository root.')
    source, files = candidates[0]
    for other, compare in candidates[1:]:
        differences = [name for name in filenames if files[name] != compare[name]]
        if differences:
            raise ValueError(f'Source mismatch between {source} and {other}: {", ".join(differences)}. Select one consistent release.')
    hashes = {name: sha(blob) for name, blob in files.items()}
    fingerprint = sha(json.dumps(hashes, sort_keys=True).encode())
    return files, {
        'sources': [entry[0] for entry in candidates],
        'archiveSHA256': archive_sha,
        'files': hashes,
        'fingerprint': fingerprint,
        'credit': 'Hack for Hearts synthetic dataset, Interfuze',
        'licence': 'https://creativecommons.org/licenses/by-nc/4.0/',
        'transformation': 'Trial-site tests with grouped analyser runs and episode links. Visit-level treatment and outcome flags, comment presence and normalised results. Individual identifiers and free text omitted.',
    }


def read_table(blob, name, required):
    reader = csv.DictReader(io.StringIO(blob.decode('utf-8-sig'), newline=''), strict=True)
    headers = reader.fieldnames or []
    missing = set(required) - set(headers)
    if missing or len(set(headers)) != len(headers):
        raise ValueError(f'{name}: missing or duplicate columns. Required columns missing: {sorted(missing)}')
    rows = []
    for row in reader:
        if None in row or None in row.values():
            raise ValueError(f'{name}: wrong column count at line {reader.line_num}')
        rows.append(row)
    return rows


def indexed(rows, key, table):
    result = {}
    for row in rows:
        value = row[key]
        if not value or value in result:
            raise ValueError(f'{table}: missing or duplicate {key}.')
        result[value] = row
    return result


def linked(mapping, key, table):
    if key not in mapping:
        raise ValueError(f'{table}: unmatched key.')
    return mapping[key]


def visit_records(rows, primary_key, visits):
    """Quarantine ambiguous records on both sides of a duplicate key before joining."""
    visit_counts = Counter(row['visit_id'] for row in rows)
    id_counts = Counter(row[primary_key] for row in rows)
    unique = {}
    conflicts = set()
    unmatched = 0
    for row in rows:
        visit, record = row['visit_id'], row[primary_key]
        if visit not in visits:
            unmatched += 1
        elif visit_counts[visit] > 1 or not record.strip() or id_counts[record] > 1:
            conflicts.add(visit)
        else:
            unique[visit] = row
    return unique, conflicts, unmatched


def code(value, mapping, column):
    if value not in mapping:
        raise ValueError(f'{column}: unexpected code {value!r}.')
    return mapping[value]


def yes(value, field):
    return code(value, {'Yes': True, 'No': False}, field)


def number(value, field, integer=False):
    if not value.strip():
        return None
    n = int(value) if integer else float(value)
    if not math.isfinite(n) or n < 0:
        raise ValueError(f'{field}: expected a nonnegative finite value.')
    return n


def calendar(value):
    if len(value) != 10 or date.fromisoformat(value).isoformat() != value:
        raise ValueError(f'Invalid clinic date {value!r}.')
    return value


def prepare(tables, fingerprint):
    regions = indexed(tables['regions'], 'region_id', 'regions')
    communities = indexed(tables['communities'], 'community_id', 'communities')
    sites = {}
    for k, r in communities.items():
        region = linked(regions, r['region_id'], 'communities.region_id')
        if yes(r['in_gas_trial'], 'in_gas_trial'):
            sites[k] = {'id': k, 'name': r['community_name'], 'regionId': r['region_id'], 'regionName': region['health_region'],
                        'jurisdiction': region['jurisdiction'],
                        'rollout': calendar(r['poct_start_date']) if r['poct_start_date'] else None,
                        'population': number(r['population'], 'population', True)}

    visits = indexed(tables['gas_visits'], 'visit_id', 'gas_visits')
    eligible = set()
    for k, r in visits.items():
        linked(communities, r['community_id'], 'gas_visits.community_id')
        calendar(r['visit_date'])
        if yes(r['eligible_for_poct_trial'], 'eligible_for_poct_trial'):
            eligible.add(k)
    tests = indexed(tables['gas_tests'], 'test_id', 'gas_tests')
    # The source pairs tests and visits one-to-one. If this changes, a visit-level
    # treatment or ARF episode must not silently count multiple times.
    by_visit = indexed(tables['gas_tests'], 'visit_id', 'gas_tests')
    treatments, treatment_conflicts, orphan_treatments = visit_records(tables['gas_treatment'], 'treatment_id', visits)
    outcomes, outcome_conflicts, orphan_outcomes = visit_records(tables['gas_outcomes'], 'outcome_id', visits)
    for tr in treatments.values():
        if tr['treatment_date']:
            calendar(tr['treatment_date'])

    indexed(tables['gas_poct_runs'], 'run_id', 'gas_poct_runs')
    runs = defaultdict(dict)
    for r in tables['gas_poct_runs']:
        key = r['test_id']
        t = linked(tests, key, 'gas_poct_runs.test_id')
        if t['visit_id'] != r['visit_id'] or t['test_type'] != 'PoCT':
            raise ValueError('Run linked to incompatible test or visit.')
        seq = code(r['run_sequence'], {'1': 1, '2': 2}, 'run_sequence')
        if seq in runs[key]:
            raise ValueError('Duplicate run sequence for a test.')
        instant = r['analysis_datetime_utc']
        if not instant.endswith('Z'):
            raise ValueError('Analyser timestamps require documented UTC Z suffix.')
        datetime.fromisoformat(instant[:-1] + '+00:00')
        runs[key][seq] = code(r['interpretation'], RUN_RESULTS, 'interpretation')

    indexed(tables['arf_episodes'], 'episode_id', 'arf_episodes')
    links = Counter()
    out_of_window = 0
    for r in tables['arf_episodes']:
        onset = date.fromisoformat(calendar(r['onset_date']))
        k = r['preceding_gas_visit_id']
        if not k:
            continue
        v = linked(visits, k, 'arf_episodes.preceding_gas_visit_id')
        if 14 <= (onset - date.fromisoformat(v['visit_date'])).days <= 42:
            links[k] += 1
        else:
            out_of_window += 1

    rows = []
    excluded = 0
    for k, t in tests.items():
        vid = t['visit_id']
        v = linked(visits, vid, 'gas_tests.visit_id')
        if vid not in eligible:
            raise ValueError('A test is linked to an ineligible visit.')
        site = v['community_id']
        if site not in sites:
            excluded += 1
            continue
        collected = calendar(t['sample_collection_date'])
        visit = v['visit_date']
        method = code(t['test_type'], {'PoCT': 1, 'Laboratory culture': 0}, 'test_type')
        first, repeat, culture = (code(t[col], RESULTS, col) for col in ('result_1', 'result_2_if_repeat', 'lab_culture_result'))
        run_sequence = runs.get(k, {})
        expected_sequence = {1: first} if method else {}
        if repeat and method:
            expected_sequence[2] = repeat
        if expected_sequence != run_sequence:
            raise ValueError('Test results and grouped analyser runs disagree for a tested visit.')
        counts = Counter(run_sequence.values())
        tr = treatments.get(vid)
        outcome = outcomes.get(vid)
        status = status_flag(tr['treated_for_gas_skin_infection']) if tr else UNKNOWN
        referral = status_flag(tr['referred_for_follow_up']) if tr else UNKNOWN
        completion = status_flag(outcome['follow_up_completed']) if outcome else UNKNOWN
        if vid in treatment_conflicts:
            referral = CONFLICT
        if vid in outcome_conflicts:
            completion = CONFLICT
        has_comment = bool(outcome and outcome['comments'].strip())
        days = number(tr['days_to_treatment'], 'days_to_treatment', True) if tr else None
        hours = number(t['result_turnaround_hours'], 'result_turnaround_hours')
        sent = int(yes(t['sample_sent_to_lab'], 'sample_sent_to_lab'))
        deviation = int(not yes(t['collected_according_to_protocol'], 'collected_according_to_protocol'))
        rows.append(TestRow(collected, None if visit == collected else visit, site, method, first, repeat, culture, sent,
                     hours, status, days, deviation, len(run_sequence), counts[3], counts[4], counts[5], links[vid],
                     referral, completion, has_comment))
    if len(rows) != len(tests) - excluded or not rows:
        raise ValueError('Trial test cardinality check failed or trial data is empty.')
    rows.sort(key=lambda r: (r.date, r.site, r.poct))
    payload = dict(schema=2, sites=list(sites.values()), rows=rows, start=rows[0].date, end=rows[-1].date, fingerprint=fingerprint)
    trial_visits = {vid for vid in by_visit if visits[vid]['community_id'] in sites}
    audit = {
        'sourceRowCounts': {k: len(v) for k, v in tables.items()}, 'uniqueSourceTests': len(tests),
        'trialTestsAfterJoins': len(rows), 'nonTrialTestsExcluded': excluded, 'eligibleVisits': len(eligible),
        'ineligibleVisits': len(visits) - len(eligible), 'eligibleVisitsWithoutTest': len(eligible - set(by_visit)),
        'testsWithoutTreatmentRecord': len(trial_visits - treatments.keys() - treatment_conflicts),
        'testsWithoutOutcomeRecord': len(trial_visits - outcomes.keys() - outcome_conflicts),
        'treatedWithoutKnownDays': sum(r.treatment == YES and r.days is None for r in rows),
        'treatmentsWithoutTest': len((treatments.keys() | treatment_conflicts) - by_visit.keys()),
        'outcomesWithoutTest': len((outcomes.keys() | outcome_conflicts) - by_visit.keys()),
        'treatmentRowsWithoutVisit': orphan_treatments, 'outcomeRowsWithoutVisit': orphan_outcomes,
        'conflictingTreatmentVisits': len(treatment_conflicts), 'conflictingOutcomeVisits': len(outcome_conflicts),
        'completionWithoutReferral': sum(r.referral == NO and r.completion == YES for r in rows),
        'linkedEpisodesOutsideWindow': out_of_window,
        'linkedEpisodesWithoutTest': sum(n for visit, n in links.items() if visit not in by_visit),
        'orphanJoinKeys': orphan_treatments + orphan_outcomes,
        'duplicatePrimaryKeys': sum(len(table) - len({r[key] for r in table}) for table, key in
                                    [(tables['gas_treatment'], 'treatment_id'), (tables['gas_outcomes'], 'outcome_id')]),
        'unknownReferralFlags': sum(r.referral == UNKNOWN for r in rows),
        'unknownCompletionFlags': sum(r.completion == UNKNOWN for r in rows),
        'unexpectedCodes': sum(row[col].strip() not in ('Yes', 'No', '', 'Unknown')
                               for table, col in [('gas_treatment', 'referred_for_follow_up'),
                                                  ('gas_treatment', 'treated_for_gas_skin_infection'),
                                                  ('gas_outcomes', 'follow_up_completed')] for row in tables[table]),
        'registerCoverageCutoff': None,
        'registerNote': 'No documented complete-through date. Only observed 14–42 day episode links are displayed; incomplete follow-up precludes an incidence rate.',
    }
    return payload, audit


def reference_metrics(payload, audit):
    rows = payload['rows']
    sites = {s['id']: s for s in payload['sites']}
    p = [r for r in rows if r.poct]
    lab = [r for r in rows if not r.poct]
    valid = (1, 2)
    def final(r):
        return r.repeat or r.first
    def positives(group):
        return [r for r in group if r.first == 1]
    def same_day(group):
        return sum(r.treatment == 2 and r.days == 0 for r in positives(group))
    def hours(group):
        known = [r.hours for r in group if r.hours is not None]
        return median(known) if known else None
    comparable = [r for r in p if final(r) in valid and r.culture in valid]
    m = {
        'visits': audit['sourceRowCounts']['gas_visits'], 'eligibleVisits': audit['eligibleVisits'], 'tests': len(rows),
        'treatmentRows': audit['sourceRowCounts']['gas_treatment'], 'start': payload['start'], 'end': payload['end'],
        'sites': len(sites), 'rolloutSites': sum(s['rollout'] is not None for s in sites.values()), 'neverSites': sum(s['rollout'] is None for s in sites.values()),
        'poctTests': len(p), 'labTests': len(lab), 'poctMedianHours': hours(p), 'labMedianHours': hours(lab),
        'poctFirstPositive': len(positives(p)), 'labFirstPositive': len(positives(lab)), 'poctSameDay': same_day(p), 'labSameDay': same_day(lab),
        'poctValidFirst': sum(r.first in valid for r in p), 'poctValidFinal': sum(final(r) in valid for r in p), 'poctFinalPositive': sum(final(r) == 1 for r in p),
        'runs': sum(r.runs for r in p), 'repeats': sum(r.runs == 2 for r in p), 'recovered': sum(r.first not in valid and final(r) in valid for r in p),
        'unresolved': sum(final(r) not in valid for r in p), 'invalidRuns': sum(r.invalid for r in p), 'indeterminateRuns': sum(r.indeterminate for r in p),
        'abortedRuns': sum(r.aborted for r in p), 'deviations': sum(r.deviation for r in rows), 'poctNotSent': sum(not r.sent for r in p), 'poctSent': sum(r.sent for r in p),
        'sentButBlank': sum(r.sent and not r.culture for r in p), 'comparable': len(comparable), 'agree': sum(final(r) == r.culture for r in comparable),
        'discordant': sum(final(r) != r.culture for r in comparable), 'linkedEpisodes': sum(r.links for r in rows), 'positiveLinks': sum(r.links for r in positives(rows)),
    }
    for group, rollout, site_key in [('rollout', '2024-12-01', 'decSites'), ('control', None, 'controlSites')]:
        ids = {s['id'] for s in sites.values() if s['rollout'] == rollout}
        m[site_key] = len(ids)
        for period, start, end in [('Before', '2023-12-01', '2024-12-01'), ('After', '2024-12-01', '2025-12-01')]:
            cohort = [r for r in rows if r.site in ids and start <= r.date < end]
            m[group + period] = [same_day(cohort), len(positives(cohort))]
    terms = [m[k] for k in ('rolloutAfter', 'rolloutBefore', 'controlAfter', 'controlBefore')]
    m['differencePp'] = round(100 * sum(sign * n / d for sign, (n, d) in zip([1, -1, -1, 1], terms)), 2) if all(d for n, d in terms) else None
    r07 = [r for r in rows if sites[r.site]['regionId'] == 'R07' and '2025-10-01' <= r.date <= '2025-11-30']
    for key, group in {
        'followUpFull': rows, 'followUpPoCT': p, 'followUpLaboratory': lab,
        'followUpR07October': [r for r in r07 if r.date < '2025-11-01'],
        'followUpR07November': [r for r in r07 if r.date >= '2025-11-01'],
        'followUpR07BothMonths': r07, 'followUpR07BothMonthsLaboratory': [r for r in r07 if not r.poct],
    }.items():
        referred = [r for r in group if r.referral == YES]
        incomplete = [r for r in referred if r.completion == NO]
        m[key] = {
            'tested': len(group), 'noReferral': sum(r.referral == NO and r.completion == NO for r in group),
            'referred': len(referred), 'complete': sum(r.completion == YES for r in referred), 'incomplete': len(incomplete),
            'blankComments': sum(not r.has_outcome_comment for r in incomplete), 'treated': sum(r.treatment == YES for r in incomplete),
        }
    m['completionNoAlone'] = sum(r.completion == NO for r in rows)
    return m


def atomic_json(path, data, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as f:
        json.dump(data, f, indent=2 if pretty else None, separators=None if pretty else (',', ':'), allow_nan=False)
        f.write('\n')
    os.replace(f.name, path)


class ReferenceMismatch(ValueError):
    """Detailed differences are already recorded in the validation report."""


def bundled_summaries():
    """Describe the fitted snapshots that Vite imports, separately from the observed extract."""
    folder = ROOT / 'src' / 'official'
    forecast = (folder / 'forecastData.json').read_bytes()
    story = (folder / 'storyData.json').read_bytes()
    meta = json.loads(forecast)['meta']
    return {
        'forecastData.json': sha(forecast), 'storyData.json': sha(story),
        'lastCompleteMonth': meta['months'][meta['lastComplete']], 'forecastMonth': meta['nextLabel'],
        'referenceInputFingerprint': REFERENCE_INPUT_FINGERPRINT,
    }


def build(root, output):
    files, manifest = discover(root)
    tables = {t: read_table(files[t + '.csv'], t, cols.split()) for t, cols in SCHEMAS.items()}
    dictionary = read_table(files['data_dictionary.csv'], 'data_dictionary', ['table', 'column'])
    listed = {(r['table'], r['column']) for r in dictionary}
    for name, cols in SCHEMAS.items():
        if any((name + '.csv', col) not in listed for col in cols.split()):
            raise ValueError(f'Missing dictionary definition for {name}.')
    payload, audit = prepare(tables, manifest['fingerprint'])
    metrics = reference_metrics(payload, audit)
    differences = {key: {'reference': expected, 'actual': metrics[key]} for key, expected in REFERENCE.items() if metrics[key] != expected}
    matched_archive = manifest['archiveSHA256'] == REFERENCE_SHA
    matched_inputs = manifest['fingerprint'] == REFERENCE_INPUT_FINGERPRINT
    manifest['bundledSummaries'] = bundled_summaries()
    payload['matchesReferenceInputs'] = matched_inputs
    validation = {'matchesReferenceArchive': matched_archive, 'matchesReferenceInputs': matched_inputs,
                  'metrics': metrics, 'referenceDifferences': differences, 'audit': audit}
    atomic_json(output / 'validation.json', validation, True)
    atomic_json(output / 'manifest.json', manifest, True)
    if (matched_archive or matched_inputs) and differences:
        raise ReferenceMismatch(f'Reference validation failed: {differences}. See generated/validation.json.')
    if not matched_inputs or (manifest['archiveSHA256'] and not matched_archive):
        print('Different source release. Inspect manifest.json and validation.json before interpreting comparisons.', file=sys.stderr)
    atomic_json(output / 'analytics.json', payload)
    print(f"Prepared {len(payload['rows']):,} unique tests at {len(payload['sites'])} trial sites. "
          f"{len(REFERENCE) - len(differences)}/{len(REFERENCE)} reference checks match. Source: {', '.join(manifest['sources'])}.")
    return validation


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=ROOT, help='Repository or template directory containing the source')
    parser.add_argument('--output', type=Path, default=None)
    parser.add_argument('--serve-error', action='store_true', help='Allow local dev server startup with a visible setup error')
    args = parser.parse_args()
    output = args.output or args.root / 'public/generated'
    try:
        build(args.root, output)
    except (ValueError, OSError, KeyError, csv.Error, zipfile.BadZipFile) as error:
        message = f'Dataset setup failed. {error} After correcting the source, run npm run data:prepare and refresh.'
        if not isinstance(error, ReferenceMismatch):
            for name in ('validation.json', 'manifest.json'):
                atomic_json(output / name, {'error': message})
        atomic_json(output / 'analytics.json', {'error': message})
        print(message, file=sys.stderr)
        return 0 if args.serve_error else 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
