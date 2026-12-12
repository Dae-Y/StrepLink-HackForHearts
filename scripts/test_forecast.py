"""Reconcile the fixed national summaries with the observed, test-grain extract."""
import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path

import prepare


class BundledForecastTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = prepare.ROOT / 'src' / 'official'
        cls.model = json.loads((source / 'forecastData.json').read_bytes())
        cls.story = json.loads((source / 'storyData.json').read_bytes())
        with tempfile.TemporaryDirectory() as tmp:
            prepare.build(prepare.ROOT, Path(tmp))
            cls.data = json.loads((Path(tmp) / 'analytics.json').read_bytes())
            cls.manifest = json.loads((Path(tmp) / 'manifest.json').read_bytes())

    def test_manifest_describes_separate_assets_from_the_reference_release(self):
        summaries = self.manifest['bundledSummaries']
        self.assertTrue(self.data['matchesReferenceInputs'])
        self.assertEqual(summaries['referenceInputFingerprint'], self.data['fingerprint'])
        for name in ('forecastData.json', 'storyData.json'):
            self.assertEqual(summaries[name], prepare.sha((prepare.ROOT / 'src' / 'official' / name).read_bytes()))
        self.assertEqual(summaries['lastCompleteMonth'], '2025-11')
        self.assertEqual(summaries['forecastMonth'], '2025-12')

    def test_observed_counts_and_valid_denominators_match_each_site_month(self):
        sites = {s['id']: s for s in self.data['sites']}
        model_sites = self.model['communities']
        self.assertCountEqual([c['id'] for c in model_sites], list(sites))
        positive, valid = Counter(), Counter()
        for row in self.data['rows']:
            key = row[2], row[0][:7]
            positive[key] += row[4] == 1
            valid[key] += row[4] in (1, 2)
        months = self.model['meta']['months']
        for c in model_sites:
            with self.subTest(community=c['id']):
                site = sites[c['id']]
                self.assertEqual((c['name'], c['region'], c['population'], c['poctStart']),
                                 (site['name'], site['regionId'], site['population'], site['rollout']))
                self.assertEqual(c['counts'], [positive[c['id'], m] for m in months])
                self.assertEqual(c['tests'], [valid[c['id'], m] for m in months])

    def test_partial_month_stays_in_surveillance_only(self):
        meta = self.model['meta']
        self.assertEqual(self.data['end'], '2025-12-15')
        self.assertEqual(meta['months'], [f'{2023 + i // 12}-{1 + i % 12:02d}' for i in range(35)])
        self.assertEqual(meta['nextMonth'], len(meta['months']))
        self.assertNotIn(meta['nextLabel'], meta['months'])
        partial = [r for r in self.data['rows'] if r[0].startswith(meta['nextLabel'])]
        self.assertEqual((len(partial), sum(r[4] == 1 for r in partial)), (188, 67))
        self.assertEqual(sum(sum(c['counts']) for c in self.model['communities']), 4713)
        for c in self.model['communities']:
            self.assertEqual(c['lag1'], c['counts'][-1])
            self.assertEqual(c['meanLag13'], round(sum(c['counts'][-3:]) / 3, 3))

    def test_story_trial_uses_full_observed_totals_without_prediction_rows(self):
        rows = self.data['rows']
        trial = self.story['trial']
        self.assertEqual(trial['tests'], len(rows))
        self.assertEqual(trial['positives'], sum(r[4] == 1 for r in rows))
        self.assertEqual(trial['treatedPositives'], sum(r[4] == 1 and r[9] == prepare.YES for r in rows))
        self.assertEqual(self.story['funnel']['arfLinkedToStrepA'], sum(r[16] for r in rows))
