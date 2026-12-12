"""Season-aware recall list: who is most likely to miss their next prophylaxis injection.

Patient-level logistic regression on dose history (numpy only), scored on a later holdout.
Writes src/official/recallData.json for the Story page's "Who to chase" tab.

    python3 forecast/recall.py
"""
import csv
import json
import random
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
OUT = ROOT / 'src' / 'official' / 'recallData.json'
SNAPSHOT = date(2025, 12, 15)  # the data ends here
TRAIN_END, TEST_START = '2023-01-01', '2024-01-01'
GAME_DATE = date(2025, 3, 1)  # a past date, so the next dose's outcome is known
SEV = {'Mild': 1, 'Moderate': 2, 'Severe': 3}
NAMES = ['intercept', 'missed_last', 'missed_2nd_last', 'missed_3rd_last', 'late_last', 'miss_rate_last6', 'miss_rate_all',
         'log_doses_so_far', 'days_since_dose_given', 'mild', 'moderate', 'severe', 'age_decades', 'interval_30d']


def read(name):
    with open(DATA / name, newline='') as f:
        return list(csv.DictReader(f))


def d(s):
    return date.fromisoformat(s)


def features(prior, sched, interval, sev, age):
    """prior: list of (date, status) before this dose, oldest first."""
    st = [s for _, s in prior]
    miss = [1 if s == 'Missed' else 0 for s in st]
    last_ok = next((dt for dt, s in reversed(prior) if s != 'Missed'), None)
    since = min((sched - last_ok).days, 730) if last_ok else 730
    pad = lambda k: miss[-k] if len(miss) >= k else 0
    return [1.0, pad(1), pad(2), pad(3), 1.0 if st and st[-1] == 'Given Late' else 0.0,
            sum(miss[-6:]) / max(1, len(miss[-6:])), sum(miss) / max(1, len(miss)), float(np.log1p(len(st))),
            since / 100.0, float(sev == 1), float(sev == 2), float(sev == 3), age / 10.0, interval / 30.0]


def fit(X, y, ridge=1e-3, iters=25):
    beta = np.zeros(X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-np.clip(X @ beta, -30, 30)))
        w = np.maximum(p * (1 - p), 1e-6)
        grad = X.T @ (y - p) - ridge * beta
        hess = X.T @ (X * w[:, None]) + ridge * np.eye(X.shape[1])
        step = np.linalg.solve(hess, grad)
        beta += step
        if np.max(np.abs(step)) < 1e-7:
            break
    return beta


def auc(y, s):
    order = np.argsort(s, kind='mergesort')
    srt = s[order]
    _, start, counts = np.unique(srt, return_index=True, return_counts=True)
    ranks = np.empty(len(s))
    ranks[order] = np.repeat(start + (counts + 1) / 2.0, counts)
    n1 = y.sum()
    return float((ranks[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * (len(y) - n1)))


def main():
    patients = {p['patient_id']: p for p in read('patients.csv')}
    communities = {c['community_id']: c for c in read('communities.csv')}
    regions = {r['region_id']: r['health_region'] for r in read('regions.csv')}
    rhd = {r['patient_id']: (d(r['diagnosis_date']), SEV[r['severity_at_diagnosis']]) for r in read('rhd_diagnoses.csv')}
    arf_last, arf_dates = {}, defaultdict(list)
    for a in read('arf_episodes.csv'):
        arf_last[a['patient_id']] = max(arf_last.get(a['patient_id'], date.min), d(a['onset_date']))
        arf_dates[a['patient_id']].append(d(a['onset_date']))
    doses = defaultdict(list)
    for r in read('prophylaxis_doses.csv'):
        doses[r['patient_id']].append((d(r['scheduled_date']), r['status'], int(r['interval_days'] or 28)))

    sev_at = lambda pid, when: rhd[pid][1] if pid in rhd and rhd[pid][0] <= when else 0
    rows, ys, dates, ev_hist, ev_sev = [], [], [], defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0])
    sev_name = {0: 'No RHD diagnosis', 1: 'Mild RHD', 2: 'Moderate RHD', 3: 'Severe RHD'}
    for pid, lst in doses.items():
        lst.sort()
        dob = d(patients[pid]['date_of_birth'])
        for i in range(3, len(lst)):
            sched, status, interval = lst[i]
            sev = sev_at(pid, sched)
            age = (sched - dob).days / 365.25
            rows.append(features([(a, b) for a, b, _ in lst[:i]], sched, interval, sev, age))
            ys.append(1 if status == 'Missed' else 0)
            dates.append(sched.isoformat())
            m1, m2 = lst[i - 1][1] == 'Missed', lst[i - 2][1] == 'Missed'
            ev_hist[(m2, m1)][0] += 1
            ev_hist[(m2, m1)][1] += status == 'Missed'
            ev_sev[sev][0] += 1
            ev_sev[sev][1] += status == 'Missed'
    X, y, dt = np.array(rows), np.array(ys, dtype=float), np.array(dates)
    train, test = dt < TRAIN_END, dt >= TEST_START
    beta_cv = fit(X[train], y[train])
    score = X[test] @ beta_cv
    yt = y[test]
    top = score >= np.quantile(score, 0.9)
    base = float(yt.mean())
    rule_two = X[test][:, 1] * X[test][:, 2]
    model = {
        'auc': round(auc(yt, score), 3), 'aucMissedLastTwo': round(auc(yt, rule_two), 3), 'aucMissedLast': round(auc(yt, X[test][:, 1]), 3),
        'baseMissRate': round(base, 3), 'topDecileMissRate': round(float(yt[top].mean()), 3), 'trainRows': int(train.sum()),
        'testRows': int(test.sum()), 'trainEnd': TRAIN_END, 'testStart': TEST_START,
    }
    beta = fit(X, y)  # final model on all history

    # ---- practice pool for the "Chase 4" game: people as they were on GAME_DATE, with what happened next
    letter = {'Given': 'G', 'Given Late': 'L', 'Missed': 'M'}
    pool = []
    for pid, lst in doses.items():
        p = patients[pid]
        before = [x for x in lst if x[0] <= GAME_DATE]
        after = [x for x in lst if x[0] > GAME_DATE]
        if p['death_date'] or len(before) < 3 or not after or before[-1][0] < GAME_DATE - timedelta(days=365):
            continue
        nxt = after[0]
        sev = sev_at(pid, GAME_DATE)
        age = (GAME_DATE - d(p['date_of_birth'])).days / 365.25
        x = np.array(features([(a, b) for a, b, _ in before], nxt[0], nxt[2], sev, age))
        pool.append({'id': pid, 'age': int(age), 'sev': sev_name[sev].split(' ')[0] if sev else 'None',
                     'recentArf': any(0 <= (GAME_DATE - t).days <= 730 for t in arf_dates.get(pid, [])),
                     'last6': ''.join(letter[b] for _, b, _ in before[-6:]), 'risk': round(float(1 / (1 + np.exp(-x @ beta_cv))), 3),
                     'missed': nxt[1] == 'Missed'})
    random.Random(7).shuffle(pool)
    pool = pool[:480]

    # ---- score everyone who is still active at the snapshot
    people = defaultdict(list)
    for pid, lst in doses.items():
        p = patients[pid]
        last_sched = lst[-1][0]
        if p['death_date'] or last_sched < SNAPSHOT - timedelta(days=365):
            continue
        due = max(last_sched + timedelta(days=lst[-1][2]), SNAPSHOT - timedelta(days=0))
        prior = [(a, b) for a, b, _ in lst if a <= SNAPSHOT]
        if len(prior) < 3:
            continue
        sev = sev_at(pid, SNAPSHOT)
        age = (SNAPSHOT - d(p['date_of_birth'])).days / 365.25
        x = np.array(features(prior, due, lst[-1][2], sev, age))
        risk = float(1 / (1 + np.exp(-x @ beta)))
        given = [a for a, b in prior if b != 'Missed']
        letter = {'Given': 'G', 'Given Late': 'L', 'Missed': 'M'}
        people[p['community_id']].append({
            'id': pid, 'age': int(age), 'sev': sev_name[sev].split(' ')[0] if sev else 'None', 'recentArf': bool(pid in arf_last and (SNAPSHOT - arf_last[pid]).days <= 730),
            'risk': round(risk, 3), 'last6': ''.join(letter[b] for _, b in prior[-6:]),
            'lastGiven': given[-1].isoformat() if given else None, 'nextDue': due.isoformat(),
        })
    out_comms, active, high, high_severe = [], 0, 0, 0
    rank = {'None': 0, 'Mild': 1, 'Moderate': 2, 'Severe': 3}
    for cid, lst in people.items():
        # risk first (to 2 decimals), then RHD severity, then a recent ARF episode
        lst.sort(key=lambda r: (-round(r['risk'], 2), -rank[r['sev']], not r['recentArf'], r['id']))
        lapsed = [r for r in lst if r['lastGiven']]
        never = [r for r in lst if not r['lastGiven']]
        active += len(lst)
        high += sum(r['risk'] >= 0.6 for r in lst)
        high_severe += sum(r['risk'] >= 0.6 and r['sev'] == 'Severe' for r in lst)
        c = communities.get(cid)
        out_comms.append({'id': cid, 'name': c['community_name'] if c else cid, 'regionName': regions.get(c['region_id'], '') if c else '',
                          'active': len(lst), 'highRisk': sum(r['risk'] >= 0.6 for r in lst),
                          'lapsedCount': sum(r['risk'] >= 0.6 for r in lapsed), 'neverCount': len(never),
                          'lapsed': lapsed[:10], 'never': never[:10]})
    out_comms.sort(key=lambda c: c['name'])
    hist = lambda a, b: ev_hist[(a, b)]
    out = {
        'snapshot': SNAPSHOT.isoformat(), 'model': model,
        'evidence': {
            'byHistory': [
                {'label': 'Last two doses given', 'n': hist(False, False)[0], 'missRate': round(hist(False, False)[1] / hist(False, False)[0], 3)},
                {'label': 'One of the last two missed', 'n': hist(False, True)[0] + hist(True, False)[0],
                 'missRate': round((hist(False, True)[1] + hist(True, False)[1]) / (hist(False, True)[0] + hist(True, False)[0]), 3)},
                {'label': 'Last two doses missed', 'n': hist(True, True)[0], 'missRate': round(hist(True, True)[1] / hist(True, True)[0], 3)}],
            'bySeverity': [{'label': sev_name[k], 'n': ev_sev[k][0], 'missRate': round(ev_sev[k][1] / ev_sev[k][0], 3)} for k in sorted(ev_sev)],
        },
        'chase': {'date': GAME_DATE.isoformat(), 'people': pool},
        'summary': {'active': active, 'highRisk': high, 'highRiskSevere': high_severe,
                    'neverGiven': sum(c['neverCount'] for c in out_comms), 'lapsedHigh': sum(c['lapsedCount'] for c in out_comms)},
        'communities': out_comms,
    }
    OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print(json.dumps({k: out[k] for k in ('snapshot', 'summary')}), 'pool', len(pool), 'missed share', round(sum(x['missed'] for x in pool) / len(pool), 3))
    print('communities', len(out_comms), 'size', OUT.stat().st_size)


if __name__ == '__main__':
    main()
