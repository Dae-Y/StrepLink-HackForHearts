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
# SHA-256 of the filename-to-digest mapping for the nine inputs read from that release.
REFERENCE_INPUT_FINGERPRINT = 'bc5882f1bbb717ef77e2a1bdeb1796f0bd2def2033bee4f4d302aa6b8e5aefb6'
SCHEMAS = {
    'regions': 'region_id health_region',
    'communities': 'community_id community_name clinic_name region_id in_gas_trial poct_start_date population',
    'gas_visits': 'visit_id community_id visit_date eligible_for_poct_trial',
    'gas_tests': 'test_id visit_id test_type sample_collection_date collected_according_to_protocol result_1 result_2_if_repeat result_turnaround_hours sample_sent_to_lab lab_culture_result',
    'gas_treatment': 'treatment_id visit_id treated_for_gas_skin_infection treatment_date days_to_treatment',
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
    treatment: int  # 0 missing record, 1 No, 2 Yes
    days: Optional[int]
    deviation: int
    runs: int
    invalid: int
    indeterminate: int
    aborted: int
    links: int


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
        'transformation': 'Trial-site joins, result-code normalisation, identifier removal, and grouping analyser runs and linked episodes by test.',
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
            raise ValueError(f'{table}: missing or duplicate {key} {value!r}.')
        result[value] = row
    return result


def linked(mapping, key, table):
    if key not in mapping:
        raise ValueError(f'{table}: unmatched key {key!r}.')
    return mapping[key]


def code(value, mapping, column):
    if value not in mapping:
        raise ValueError(f'{column}: unexpected code {value!r}.')
    return mapping[value]


def yes(value, field):
    return code(value, {'Yes': True, 'No': False}, field)


def number(value, field, integer=False):
    if value == '':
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
    indexed(tables['gas_treatment'], 'treatment_id', 'gas_treatment')
    treatments = indexed(tables['gas_treatment'], 'visit_id', 'gas_treatment')
    for k, tr in treatments.items():
        linked(visits, k, 'gas_treatment.visit_id')
        if tr['treatment_date']:
            calendar(tr['treatment_date'])
        yes(tr['treated_for_gas_skin_infection'], 'treated_for_gas_skin_infection')

    indexed(tables['gas_poct_runs'], 'run_id', 'gas_poct_runs')
    runs = defaultdict(dict)
    for r in tables['gas_poct_runs']:
        key = r['test_id']
        t = linked(tests, key, 'gas_poct_runs.test_id')
        if t['visit_id'] != r['visit_id'] or t['test_type'] != 'PoCT':
            raise ValueError('Run linked to incompatible test or visit.')
        seq = code(r['run_sequence'], {'1': 1, '2': 2}, 'run_sequence')
        if seq in runs[key]:
            raise ValueError(f'Duplicate run sequence for test {key}.')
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
            raise ValueError(f'Test {k} is linked to an ineligible visit.')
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
            raise ValueError(f'Test results and grouped analyser runs disagree for {k}.')
        counts = Counter(run_sequence.values())
        tr = treatments.get(vid)
        status = (2 if tr['treated_for_gas_skin_infection'] == 'Yes' else 1) if tr else 0
        days = number(tr['days_to_treatment'], 'days_to_treatment', True) if tr else None
        hours = number(t['result_turnaround_hours'], 'result_turnaround_hours')
        sent = int(yes(t['sample_sent_to_lab'], 'sample_sent_to_lab'))
        deviation = int(not yes(t['collected_according_to_protocol'], 'collected_according_to_protocol'))
        rows.append(TestRow(collected, None if visit == collected else visit, site, method, first, repeat, culture, sent,
                     hours, status, days, deviation, len(run_sequence), counts[3], counts[4], counts[5], links[vid]))
    if len(rows) != len(tests) - excluded or not rows:
        raise ValueError('Trial test cardinality check failed or trial data is empty.')
    rows.sort(key=lambda r: (r.date, r.site, r.poct))
    payload = dict(schema=1, sites=list(sites.values()), rows=rows, start=rows[0].date, end=rows[-1].date, fingerprint=fingerprint)
    audit = {
        'sourceRowCounts': {k: len(v) for k, v in tables.items()}, 'uniqueSourceTests': len(tests),
        'trialTestsAfterJoins': len(rows), 'nonTrialTestsExcluded': excluded, 'eligibleVisits': len(eligible),
        'ineligibleVisits': len(visits) - len(eligible), 'eligibleVisitsWithoutTest': len(eligible - set(by_visit)),
        'testsWithoutTreatmentRecord': sum(r.treatment == 0 for r in rows), 'treatedWithoutKnownDays': sum(r.treatment == 2 and r.days is None for r in rows),
        'treatmentsWithoutTest': len(set(treatments) - set(by_visit)), 'linkedEpisodesOutsideWindow': out_of_window,
        'linkedEpisodesWithoutTest': sum(n for visit, n in links.items() if visit not in by_visit),
        'orphanJoinKeys': 0, 'duplicatePrimaryKeys': 0, 'unexpectedCodes': 0,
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
    return m


def atomic_json(path, data, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as f:
        json.dump(data, f, indent=2 if pretty else None, separators=None if pretty else (',', ':'), allow_nan=False)
        f.write('\n')
    os.replace(f.name, path)


class ReferenceMismatch(ValueError):
    """Detailed differences are already recorded in the validation report."""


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
