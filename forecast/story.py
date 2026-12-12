"""Aggregate the whole synthetic dataset into src/official/storyData.json for the Story page.

Uses every table: Strep A visits/tests/participants, patients, ARF episodes, RHD diagnoses,
prophylaxis doses and adherence, echocardiograms, surgery, monthly ARF counts, population,
age bands, regions, communities and initiatives.

    python3 forecast/story.py
"""
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
OUT = ROOT / 'src' / 'official' / 'storyData.json'
POS = 'Strep A detected'


def read(name):
    with open(DATA / name, newline='') as f:
        return list(csv.DictReader(f))


def main():
    regions = {r['region_id']: r for r in read('regions.csv')}
    patients = {p['patient_id']: p for p in read('patients.csv')}
    arf = read('arf_episodes.csv')
    rhd = read('rhd_diagnoses.csv')
    echo = read('echocardiograms.csv')
    surgery = read('surgery.csv')
    visits = {v['visit_id']: v for v in read('gas_visits.csv')}
    tests = read('gas_tests.csv')
    participants = read('gas_participants.csv')
    treatment = read('gas_treatment.csv')
    bands = read('age_bands.csv')
    initiatives = read('initiatives.csv')
    monthly = read('monthly_counts.csv')
    population = read('population.csv')
    adherence = read('adherence_summary.csv')

    # ---- Strep A trial
    first_pos = {t['visit_id'] for t in tests if t['result_1'] == POS}
    treated_pos = sum(1 for t in treatment if t['visit_id'] in first_pos and t['treated_for_gas_skin_infection'] == 'Yes')
    trial = {'visits': len(visits), 'participants': len(participants), 'tests': len(tests), 'positives': len(first_pos),
             'treatedPositives': treated_pos,
             'participantsLinkedToRegister': sum(1 for p in participants if p['patient_id'])}

    # ---- link from Strep A visits to ARF
    linked = [a for a in arf if a['preceding_gas_visit_id']]
    link_positive = sum(1 for a in linked if a['preceding_gas_visit_id'] in first_pos)
    funnel = {
        'patients': len(patients), 'deaths': sum(1 for p in patients.values() if p['death_date']),
        'arfEpisodes': len(arf), 'arfFirst': sum(1 for a in arf if a['episode_type'] == 'First'),
        'arfRecurrent': sum(1 for a in arf if a['episode_type'] == 'Recurrent'),
        'arfLinkedToStrepA': len(linked), 'arfLinkedPositive': link_positive,
        'rhd': len(rhd), 'rhdSeverity': dict(Counter(d['severity_at_diagnosis'] for d in rhd)),
        'echos': len(echo), 'echosSevere': sum(1 for e in echo if e['severity_finding'] == 'Severe'),
        'surgeries': len(surgery), 'surgeryTypes': dict(Counter(s['procedure_type'] for s in surgery).most_common(4)),
    }

    # ---- seasonality: ARF onsets by calendar month vs the Strep A trial
    moy = Counter(int(a['onset_date'][5:7]) - 1 for a in arf)
    mean_arf = sum(moy.values()) / 12
    arf_index = [round(moy[k] / mean_arf, 3) for k in range(12)]

    # ---- who gets ARF: onset age bands
    def band_of(age):
        for b in bands:  # the oldest band has a blank age_max
            if int(b['age_min']) <= age <= (int(b['age_max']) if b['age_max'] else 999):
                return b['age_band']
        return bands[0]['age_band']
    age_counts = Counter(band_of(int(a['age_at_onset'])) for a in arf if a['age_at_onset'] != '')
    arf_by_age = [{'band': b['age_band'], 'n': age_counts.get(b['age_band'], 0)} for b in bands]

    # ---- ARF rate per 100k Indigenous people by year (monthly_counts over population)
    pop_year = defaultdict(int)
    for p in population:
        if p['indigenous_status'] == 'Indigenous':
            pop_year[p['year']] += int(p['population'])
    cases_year = defaultdict(int)
    for m in monthly:
        cases_year[m['year_month'][:4]] += int(m['arf_cases_indigenous'])
    arf_rate = [{'year': int(y), 'cases': cases_year[y], 'per100k': round(100000 * cases_year[y] / pop_year[y], 1)}
                for y in sorted(cases_year) if pop_year.get(y)]

    # ---- secondary prophylaxis (adherence_summary rows come from prophylaxis_doses)
    by_region_year = defaultdict(lambda: [0, 0])
    met = Counter()
    rows_2025 = 0
    for a in adherence:
        region = patients[a['patient_id']]['region_id']
        key = (region, int(a['year']))
        by_region_year[key][0] += int(a['doses_given'])
        by_region_year[key][1] += int(a['doses_scheduled'])
        if a['year'] == '2025':
            rows_2025 += 1
            met[a['met_80pct_target']] += 1
    pairs = defaultdict(Counter)
    for a in adherence:
        if a['year'] == '2025':
            pairs[patients[a['patient_id']]['region_id']][(int(a['doses_scheduled']), int(a['doses_given']))] += 1
    years = sorted({k[1] for k in by_region_year})
    pct = lambda g, s: round(100 * g / s, 1) if s else None
    region_rows = [{'id': r, 'name': regions[r]['health_region'], 'adherence2025': pct(*by_region_year[(r, 2025)]),
                    'series': [pct(*by_region_year[(r, y)]) for y in years],
                    'pairs': [[sch, giv, n] for (sch, giv), n in sorted(pairs[r].items())]}
                   for r in sorted(regions) if (r, 2025) in by_region_year]
    all_g = sum(v[0] for k, v in by_region_year.items() if k[1] == 2025)
    all_s = sum(v[1] for k, v in by_region_year.items() if k[1] == 2025)
    doses = read('prophylaxis_doses.csv')
    status = Counter(d['status'] for d in doses)
    initiative_rows = []
    for i in initiatives:
        row = {'id': i['initiative_id'], 'name': i['name'], 'type': i['type'], 'regions': i['region_ids'].split(';'),
               'start': i['start_date'], 'end': i['end_date'] or None, 'effectOn': i['effect_on']}
        if i['effect_on'] == 'adherence':
            sy = int(i['start_date'][:4])
            g_pre = [by_region_year[(r, y)] for r in row['regions'] for y in years if y < sy and (r, y) in by_region_year]
            g_post = [by_region_year[(r, y)] for r in row['regions'] for y in years if y > sy and (r, y) in by_region_year]
            row['before'] = pct(sum(g[0] for g in g_pre), sum(g[1] for g in g_pre))
            row['after'] = pct(sum(g[0] for g in g_post), sum(g[1] for g in g_post))
        initiative_rows.append(row)

    out = {
        'trial': trial, 'funnel': funnel,
        'seasonal': {'arfIndex': arf_index, 'arfEpisodesUsed': sum(moy.values())},
        'arfByAge': arf_by_age, 'arfRate': arf_rate,
        'prophylaxis': {'years': years, 'doses': len(doses), 'given': status.get('Given', 0), 'missed': status.get('Missed', 0),
                        'adherence2025': pct(all_g, all_s), 'patients2025': rows_2025,
                        'metTarget2025': met.get('Y', 0), 'regions': region_rows},
        'initiatives': initiative_rows,
    }
    OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print(json.dumps(out, indent=1)[:6000])


if __name__ == '__main__':
    main()
