import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from copy import deepcopy
from pathlib import Path

import prepare


def small_source():
    return {
        'regions': [{'region_id': '01', 'jurisdiction': 'WA', 'health_region': 'Region A'}],
        'communities': [{'community_id': '001', 'community_name': 'Clinic community', 'clinic_name': 'Clinic A',
                         'region_id': '01', 'in_gas_trial': 'Yes', 'poct_start_date': '', 'population': ''}],
        'gas_visits': [{'visit_id': '0001', 'community_id': '001', 'visit_date': '2024-02-01', 'eligible_for_poct_trial': 'Yes'},
                       {'visit_id': '0002', 'community_id': '001', 'visit_date': '2024-02-01', 'eligible_for_poct_trial': 'No'}],
        'gas_tests': [{'test_id': '0003', 'visit_id': '0001', 'test_type': 'PoCT', 'sample_collection_date': '2024-02-02',
                       'collected_according_to_protocol': 'Yes', 'result_1': 'Strep A detected', 'result_2_if_repeat': '',
                       'lab_culture_result': '', 'result_turnaround_hours': '', 'sample_sent_to_lab': 'No'}],
        'gas_treatment': [{'treatment_id': '0004', 'visit_id': '0001', 'treated_for_gas_skin_infection': 'Yes',
                           'days_to_treatment': '', 'treatment_date': '', 'referred_for_follow_up': 'Yes'}],
        'gas_outcomes': [{'outcome_id': '0007', 'visit_id': '0001', 'follow_up_completed': 'No', 'comments': '   '}],
        'gas_poct_runs': [{'run_id': '0005', 'test_id': '0003', 'visit_id': '0001', 'run_sequence': '1',
                           'analysis_datetime_utc': '2024-02-01T16:03:00Z', 'interpretation': 'Detected'}],
        'arf_episodes': [],
    }


class PreparationTests(unittest.TestCase):
    def setUp(self):
        self.tables = small_source()

    def prepared(self):
        return prepare.prepare(self.tables, 'test-source')

    def test_trial_geography_uses_region_jurisdiction_without_coordinates(self):
        payload, _ = self.prepared()
        self.assertEqual(payload['sites'][0]['jurisdiction'], 'WA')
        self.assertEqual(payload['sites'][0]['regionId'], '01')
        self.assertEqual(payload['rows'][0].site, '001')

    def test_official_regression_fields(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = prepare.build(prepare.ROOT, Path(tmp))
            self.assertTrue(report['matchesReferenceInputs'])
            self.assertEqual(report['metrics'], prepare.REFERENCE)
            self.assertEqual(report['audit']['trialTestsAfterJoins'], report['metrics']['tests'])
            payload = json.loads((Path(tmp) / 'analytics.json').read_text())
            self.assertEqual(payload['schema'], 2)
            self.assertTrue(all(len(row) == 20 and isinstance(row[-1], bool) for row in payload['rows']))
            self.assertNotIn('patient_id', (Path(tmp) / 'analytics.json').read_text())
            manifest = json.loads((Path(tmp) / 'manifest.json').read_text())
            self.assertIn('gas_outcomes.csv', manifest['files'])
            self.assertEqual(payload['fingerprint'], manifest['fingerprint'])
            self.assertEqual(report['matchesReferenceArchive'], manifest['archiveSHA256'] == prepare.REFERENCE_SHA)

    def test_missing_treatment_and_unknown_days_are_distinct_from_same_day(self):
        payload, audit = self.prepared()
        self.assertEqual((payload['rows'][0].treatment, payload['rows'][0].days), (2, None))
        self.assertEqual(prepare.reference_metrics(payload, audit)['poctSameDay'], 0)
        self.tables['gas_treatment'][0]['days_to_treatment'] = '  '
        self.assertIsNone(self.prepared()[0]['rows'][0].days)
        self.tables['gas_treatment'].clear()
        payload, audit = self.prepared()
        self.assertEqual((payload['rows'][0].treatment, payload['rows'][0].days), (0, None))
        self.assertEqual(audit['testsWithoutTreatmentRecord'], 1)

    def test_explicit_no_distinguished_from_missing_record(self):
        self.tables['gas_treatment'][0]['treated_for_gas_skin_infection'] = 'No'
        payload, _ = self.prepared()
        self.assertEqual(payload['rows'][0].treatment, 1)

    def test_local_collection_and_visit_date_not_utc_analysis_date(self):
        payload, audit = self.prepared()
        row = payload['rows'][0]
        self.assertEqual(row.date, '2024-02-02')
        self.assertEqual(row.visit_date_override, '2024-02-01')
        self.assertEqual(row.site, '001')
        self.assertIsNone(row.hours)
        self.assertIsNone(payload['sites'][0]['population'])
        self.assertEqual((audit['ineligibleVisits'], audit['eligibleVisitsWithoutTest']), (1, 0))

    def test_repeat_and_episode_links_aggregated_before_join(self):
        t = self.tables['gas_tests'][0]
        t.update(result_1='Assay Invalid. Repeat Assay.', result_2_if_repeat='Assay Invalid. Repeat Assay.',
                 lab_culture_result='Strep A detected', sample_sent_to_lab='Yes')
        run = self.tables['gas_poct_runs'][0]
        run['interpretation'] = 'Invalid'
        self.tables['gas_poct_runs'].append(dict(run, run_id='0006', run_sequence='2'))
        self.tables['arf_episodes'] = [
            {'episode_id': str(i), 'onset_date': day, 'preceding_gas_visit_id': '0001'}
            for i, day in enumerate(['2024-02-15', '2024-03-14', '2024-03-15'])
        ]
        payload, audit = self.prepared()
        self.assertEqual(len(payload['rows']), 1)
        r = payload['rows'][0]
        self.assertEqual((r.runs, r.invalid, r.links), (2, 2, 2))
        stats = prepare.reference_metrics(payload, audit)
        self.assertEqual((stats['poctValidFinal'], stats['unresolved'], stats['comparable']), (0, 1, 0))
        self.assertEqual(audit['linkedEpisodesOutsideWindow'], 1)

    def test_rejects_duplicate_keys_before_joining_tests_or_runs(self):
        for table, patch in [('gas_tests', {}), ('gas_tests', {'test_id': 'another'}),
                             ('gas_poct_runs', {'run_id': 'another'})]:
            with self.subTest(table=table, patch=patch):
                source = deepcopy(self.tables)
                source[table].append(dict(source[table][0], **patch))
                with self.assertRaisesRegex(ValueError, 'duplicate|Duplicate'):
                    prepare.prepare(source, 'test')

    def test_duplicate_visit_or_record_keys_quarantined_without_join_fanout(self):
        for table, pk, flag in [('gas_treatment', 'treatment_id', 'referral'), ('gas_outcomes', 'outcome_id', 'completion')]:
            for patch in [{}, {pk: 'another'}, {'visit_id': '0002'}]:
                with self.subTest(table=table, patch=patch):
                    source = deepcopy(self.tables)
                    source[table].append(dict(source[table][0], **patch))
                    payload, _ = prepare.prepare(source, 'test')
                    row, = payload['rows']
                    self.assertEqual(getattr(row, flag), prepare.CONFLICT)
                    if table == 'gas_outcomes':
                        self.assertEqual(row.referral, prepare.YES)
                        self.assertFalse(row.has_outcome_comment)
                    else:
                        self.assertEqual((row.treatment, row.days), (prepare.UNKNOWN, None))

    def test_missing_outcomes_or_flags_preserve_known_referral(self):
        for flag in ['', ' Unknown ', 'unrecognised']:
            self.tables['gas_outcomes'][0]['follow_up_completed'] = flag
            row, = self.prepared()[0]['rows']
            self.assertEqual((row.referral, row.completion), (prepare.YES, prepare.UNKNOWN))
        self.tables['gas_outcomes'].clear()
        payload, audit = self.prepared()
        self.assertEqual(audit['testsWithoutOutcomeRecord'], 1)
        self.assertEqual((payload['rows'][0].referral, payload['rows'][0].completion), (prepare.YES, prepare.UNKNOWN))

    def test_outside_register_rows_excluded_and_audited(self):
        for table, key in [('gas_treatment', 'treatment_id'), ('gas_outcomes', 'outcome_id')]:
            for visit in ['', 'absent', '0002']:
                self.tables[table].append(dict(self.tables[table][0], visit_id=visit, **{key: 'extra' + visit}))
        payload, audit = self.prepared()
        self.assertEqual(len(payload['rows']), 1)
        self.assertEqual((audit['treatmentRowsWithoutVisit'], audit['outcomeRowsWithoutVisit']), (2, 2))
        self.assertEqual((audit['treatmentsWithoutTest'], audit['outcomesWithoutTest']), (1, 1))

    def test_nonblank_trimmed_comment_is_only_a_boolean_in_the_extract(self):
        row, = self.prepared()[0]['rows']
        self.assertIs(row.has_outcome_comment, False)
        self.tables['gas_outcomes'][0]['comments'] = '  private outcome text  '
        payload, _ = self.prepared()
        self.assertIs(payload['rows'][0].has_outcome_comment, True)
        self.assertNotIn('private outcome text', json.dumps(payload))

    def test_conflicting_completion_and_treatment_context_are_independent(self):
        self.tables['gas_treatment'][0].update(referred_for_follow_up='No', treated_for_gas_skin_infection='')
        self.tables['gas_outcomes'][0]['follow_up_completed'] = 'Yes'
        payload, audit = self.prepared()
        row, = payload['rows']
        self.assertEqual((row.referral, row.completion, row.treatment), (prepare.NO, prepare.YES, prepare.UNKNOWN))
        self.assertEqual(audit['completionWithoutReferral'], 1)

    def test_dangling_keys_fail_visibly(self):
        self.tables['gas_tests'][0]['visit_id'] = '9999'
        with self.assertRaisesRegex(ValueError, 'incompatible|unmatched'):
            self.prepared()

    def test_unknown_result_does_not_become_negative(self):
        self.tables['gas_tests'][0]['result_1'] = 'not a recognised result'
        with self.assertRaisesRegex(ValueError, 'unexpected code'):
            self.prepared()

    def test_real_csv_reader_handles_quoted_commas_and_rejects_bad_schema(self):
        rows = prepare.read_table(b'id,name\r\n001,"Fictional, Clinic"\r\n', 'example', ['name'])
        self.assertEqual(rows, [{'id': '001', 'name': 'Fictional, Clinic'}])
        with self.assertRaisesRegex(ValueError, 'missing or duplicate'):
            prepare.read_table(b'id,title', 'example', ['name'])

    def test_missing_source_replaces_stale_metrics_with_setup_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dest = root / 'public' / 'generated'
            dest.mkdir(parents=True)
            (dest / 'analytics.json').write_text('{"rows":[1]}')
            result = subprocess.run([sys.executable, str(prepare.ROOT / 'scripts/prepare.py'), '--root', tmp], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            data = json.loads((dest / 'analytics.json').read_text())
            self.assertIn('strep-a-synthetic.zip', data['error'])
            self.assertNotIn('rows', data)
            self.assertIn('error', json.loads((dest / 'validation.json').read_text()))
            self.assertIn('error', json.loads((dest / 'manifest.json').read_text()))

    def test_archive_with_unsafe_member_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            with zipfile.ZipFile(Path(tmp) / 'strep-a-synthetic.zip', 'w') as z:
                z.writestr('../wrong.txt', 'ignore me')
            with self.assertRaisesRegex(ValueError, 'unsafe'):
                prepare.discover(Path(tmp))

    def test_disagreeing_consumed_sources_stop_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            files = {name + '.csv': b'data' for name in prepare.SCHEMAS}
            files.update({'data_dictionary.csv': b'dictionary', 'README_POCT_HL7.md': b'guide'})
            for base in (root / 'data', root / 'strep-a-synthetic' / 'data'):
                base.mkdir(parents=True)
                for name, blob in files.items():
                    (base / name).write_bytes(blob)
            (root / 'data/gas_tests.csv').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Source mismatch'):
                prepare.discover(root)


if __name__ == '__main__':
    unittest.main()
