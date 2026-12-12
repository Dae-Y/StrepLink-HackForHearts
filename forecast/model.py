"""Early-warning forecast of monthly Strep A positive tests per community.

Negative-binomial regression (IRLS, numpy only) on the synthetic Hack for Hearts data.
Writes src/official/forecastData.json, which the Forecast page of the React app imports.

    python3 forecast/model.py
"""
import csv
import json
import math
from collections import defaultdict
from datetime import date
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
OUT = ROOT / 'src' / 'official' / 'forecastData.json'

HOLDOUT = 12  # last 12 complete months are scored out-of-sample
POSITIVE = 'Strep A detected'  # first-result positives, PoCT and culture combined
FEATURES = ['intercept', 'sin12', 'cos12', 'sin6', 'cos6', 'log1p_lag1', 'log1p_mean_lag1_3', 'poct_active']


def read(name):
    with open(DATA / name, newline='') as f:
        return list(csv.DictReader(f))


def month_index(d):  # months since 2023-01
    return (d.year - 2023) * 12 + d.month - 1


def month_label(i):
    return f'{2023 + i // 12}-{i % 12 + 1:02d}'


def design_row(m, pop, lag1, mean13, poct):
    ang = 2 * math.pi * (m % 12) / 12
    return [1.0, math.sin(ang), math.cos(ang), math.sin(2 * ang), math.cos(2 * ang),
            math.log1p(lag1), math.log1p(mean13), float(poct)]


def build():
    comms = {c['community_id']: c for c in read('communities.csv')}
    visits = {v['visit_id']: v for v in read('gas_visits.csv')}
    first_visit = {}
    for v in visits.values():
        i = month_index(date.fromisoformat(v['visit_date']))
        c = v['community_id']
        first_visit[c] = min(first_visit.get(c, i), i)
    counts = defaultdict(int)
    valid = defaultdict(int)  # first results that were either detected or not detected
    last_day = date(2023, 1, 1)
    for t in read('gas_tests.csv'):
        d = date.fromisoformat(t['sample_collection_date'])
        last_day = max(last_day, d)
        key = (visits[t['visit_id']]['community_id'], month_index(d))
        if t['result_1'] in (POSITIVE, 'Strep A not detected'):
            valid[key] += 1
        if t['result_1'] == POSITIVE:
            counts[key] += 1
    # The final month is partial when the data stops mid-month, so it is not scored.
    next_day = date.fromordinal(last_day.toordinal() + 1)
    last_complete = month_index(last_day) if next_day.month != last_day.month else month_index(last_day) - 1
    return comms, first_visit, counts, valid, last_complete


def fit_nb(X, y, offset, alpha, ridge=1e-4, iters=50):
    beta = np.zeros(X.shape[1])
    beta[0] = math.log(max(y.mean(), 1e-3) / max(np.exp(offset).mean(), 1e-9))
    for _ in range(iters):
        eta = X @ beta + offset
        mu = np.exp(np.clip(eta, -20, 20))
        w = mu / (1 + alpha * mu)
        z = eta - offset + (y - mu) / mu
        A = X.T @ (X * w[:, None]) + ridge * np.eye(X.shape[1])
        new = np.linalg.solve(A, X.T @ (w * z))
        if np.max(np.abs(new - beta)) < 1e-8:
            beta = new
            break
        beta = new
    return beta


def fit(X, y, offset):
    beta = fit_nb(X, y, offset, 0.0)  # Poisson start
    alpha = 0.1
    for _ in range(5):
        mu = np.exp(X @ beta + offset)
        alpha = max(1e-4, float(np.sum((y - mu) ** 2 - mu) / np.sum(mu ** 2)))
        beta = fit_nb(X, y, offset, alpha)
    return beta, alpha


def nb_quantiles(mu, alpha, probs):
    """Smallest k with CDF(k) >= p for a negative binomial with mean mu, variance mu + alpha*mu^2."""
    r = 1 / alpha
    p = r / (r + mu)
    logp, log1mp = math.log(p), math.log1p(-p)
    out, cdf, k, pending = {}, 0.0, 0, sorted(probs)
    while pending and k < 100000:
        cdf += math.exp(math.lgamma(k + r) - math.lgamma(r) - math.lgamma(k + 1) + r * logp + k * log1mp)
        while pending and cdf >= pending[0]:
            out[pending.pop(0)] = k
        k += 1
    for q in pending:
        out[q] = k
    return out


def interval(mu, alpha):
    q = nb_quantiles(mu, alpha, [0.025, 0.10, 0.90, 0.975])
    return {'lo95': q[0.025], 'lo80': q[0.10], 'hi80': q[0.90], 'hi95': q[0.975]}


def main():
    comms, first_visit, counts, valid, last = build()
    region_names = {r['region_id']: r['health_region'] for r in read('regions.csv')}
    months = list(range(0, last + 1))
    split = last - HOLDOUT + 1  # first held-out month
    ids = sorted(first_visit)
    series = {c: [counts.get((c, m), 0) for m in months] for c in ids}

    def poct_flag(c, m):
        s = comms[c]['poct_start_date']
        return 1 if s and month_index(date.fromisoformat(s)) <= m else 0

    def row(c, m):
        lag1 = series[c][m - 1]
        prior = [series[c][k] for k in (m - 1, m - 2, m - 3) if k >= first_visit[c]]
        return design_row(m, float(comms[c]['population']), lag1, sum(prior) / len(prior), poct_flag(c, m))

    rows = [(c, m) for c in ids for m in months if m >= first_visit[c] + 1]
    X = np.array([row(c, m) for c, m in rows])
    y = np.array([series[c][m] for c, m in rows], dtype=float)
    off = np.array([math.log(float(comms[c]['population'])) for c, _ in rows])
    is_train = np.array([m < split for _, m in rows])

    beta_cv, alpha_cv = fit(X[is_train], y[is_train], off[is_train])
    beta, alpha = fit(X, y, off)  # final model, all complete months

    # ---- out-of-sample one-step-ahead backtest (true lags, coefficients frozen at the split)
    back = defaultdict(dict)
    err = {'model': [], 'last_month': [], 'seasonal_naive': []}
    cover80 = cover95 = n = 0
    for (c, m), xr, yy, oo in zip(rows, X, y, off):
        if m < split:
            continue
        mu = float(np.exp(xr @ beta_cv + oo))
        iv = interval(mu, alpha_cv)
        back[c][m] = {'mu': round(mu, 3), **iv}
        n += 1
        cover80 += iv['lo80'] <= yy <= iv['hi80']
        cover95 += iv['lo95'] <= yy <= iv['hi95']
        err['model'].append(abs(yy - mu))
        err['last_month'].append(abs(yy - series[c][m - 1]))
        if m - 12 >= first_visit[c]:
            err['seasonal_naive'].append(abs(yy - series[c][m - 12]))
    # Stronger baseline: population x average rate for that calendar month, fitted on training months only.
    rate_num, rate_den = defaultdict(float), defaultdict(float)
    for (c, m), keep in zip(rows, is_train):
        if keep:
            rate_num[m % 12] += series[c][m]
            rate_den[m % 12] += float(comms[c]['population'])
    month_rate = {k: rate_num[k] / rate_den[k] for k in rate_den}
    seasonal_rate = lambda c, m: float(comms[c]['population']) * month_rate[m % 12]
    both = [(c, m) for (c, m) in rows if m >= split and m - 12 >= first_visit[c]]
    mae_both = {  # same rows for every method, so the comparison is fair
        'model': float(np.mean([abs(series[c][m] - back[c][m]['mu']) for c, m in both])),
        'seasonal_rate': float(np.mean([abs(series[c][m] - seasonal_rate(c, m)) for c, m in both])),
        'last_month': float(np.mean([abs(series[c][m] - series[c][m - 1]) for c, m in both])),
        'seasonal_naive': float(np.mean([abs(series[c][m] - series[c][m - 12]) for c, m in both])),
    }

    # Yes/no view: will a community-month have more positives than that community's typical (median) month?
    held = [(c, m) for (c, m) in rows if m >= split]
    median = {c: float(np.median([series[c][k] for k in range(first_visit[c], split)])) for c in ids}
    predictors = {
        'model': lambda c, m: back[c][m]['mu'] > median[c],
        'seasonal_rate': lambda c, m: seasonal_rate(c, m) > median[c],
        'last_month': lambda c, m: series[c][m - 1] > median[c],
        'always_high': lambda c, m: True,
    }
    classification = {}
    for name, pred in predictors.items():
        tp = fp = fn = tn = 0
        for c, m in held:
            actual, guess = series[c][m] > median[c], pred(c, m)
            tp += actual and guess
            fp += (not actual) and guess
            fn += actual and not guess
            tn += (not actual) and not guess
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        classification[name] = {'tp': tp, 'fp': fp, 'fn': fn, 'tn': tn, 'accuracy': round((tp + tn) / len(held), 3),
                                'precision': round(prec, 3), 'recall': round(rec, 3),
                                'f1': round(2 * prec * rec / (prec + rec), 3) if prec + rec else 0.0}
    classification['share_high'] = round(sum(series[c][m] > median[c] for c, m in held) / len(held), 3)

    # ---- next-month forecast from the final model
    nxt = last + 1
    seasonal = []
    for k in range(12):
        ang = 2 * math.pi * k / 12
        seasonal.append(math.exp(beta[1] * math.sin(ang) + beta[2] * math.cos(ang)
                                 + beta[3] * math.sin(2 * ang) + beta[4] * math.cos(2 * ang)))
    mean_seasonal = sum(seasonal) / 12
    seasonal = [round(s / mean_seasonal, 3) for s in seasonal]

    communities = []
    for c in ids:
        prior = [series[c][k] for k in (last, last - 1, last - 2) if k >= first_visit[c]]
        mean13 = sum(prior) / len(prior)
        poct = poct_flag(c, nxt)
        mu = float(math.exp(np.array(design_row(nxt, 0, series[c][last], mean13, poct)) @ beta)
                   * float(comms[c]['population']))
        latest = back[c].get(last)
        flag = None
        if latest:
            actual = series[c][last]
            flag = 'above' if actual > latest['hi95'] else 'below' if actual < latest['lo95'] else None
        communities.append({
            'id': c, 'name': comms[c]['community_name'], 'region': comms[c]['region_id'],
            'regionName': region_names[comms[c]['region_id']], 'remoteness': comms[c]['remoteness'],
            'lat': float(comms[c]['lat']), 'lon': float(comms[c]['lon']),
            'tests': [valid.get((c, m), 0) for m in months],
            'population': int(comms[c]['population']), 'poctStart': comms[c]['poct_start_date'] or None,
            'firstMonth': first_visit[c], 'counts': series[c],
            'backtest': {str(m): v for m, v in back[c].items()},
            'flag': flag, 'lag1': series[c][last], 'meanLag13': round(mean13, 3), 'poctNext': poct,
            'next': {'mu': round(mu, 3), **interval(mu, alpha)},
        })

    out = {
        'meta': {'months': [month_label(m) for m in months], 'holdoutStart': split, 'lastComplete': last,
                 'nextMonth': nxt, 'nextLabel': month_label(nxt), 'features': FEATURES,
                 'target': 'first-result Strep A detected, PoCT and culture combined'},
        'model': {'coef': [round(float(b), 6) for b in beta], 'alpha': round(alpha, 5),
                  'coefHoldout': [round(float(b), 6) for b in beta_cv], 'alphaHoldout': round(alpha_cv, 5),
                  'seasonalIndex': seasonal, 'trainRows': int(len(y))},
        'metrics': {'holdoutRows': n, 'cover80': round(cover80 / n, 3), 'cover95': round(cover95 / n, 3),
                    'maeSameRows': {k: round(v, 3) for k, v in mae_both.items()}, 'maeRowsCompared': len(both),
                    'classification': classification, 'maeModelAllHoldout': round(float(np.mean(err['model'])), 3),
                    'maeLastMonthAllHoldout': round(float(np.mean(err['last_month'])), 3)},
        'communities': communities,
    }
    OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print(json.dumps({k: out[k] for k in ('meta', 'metrics')}, indent=1))
    print('alpha', alpha, 'coef', dict(zip(FEATURES, out['model']['coef'])))
    print('seasonal index (Jan..Dec)', seasonal)
    print('flags', [(c['name'], c['flag']) for c in communities if c['flag']])


if __name__ == '__main__':
    main()
