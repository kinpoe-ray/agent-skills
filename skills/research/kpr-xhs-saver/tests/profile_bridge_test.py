"""Only standard-library fakes. Never import an installed provider or open a session."""

import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import venv
from pathlib import Path
from types import SimpleNamespace as Fake
from unittest.mock import Mock, patch

path = Path(__file__).resolve().parents[1] / 'scripts' / 'profile.py'
spec = importlib.util.spec_from_file_location('kpr_profile', path)
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


class BridgeTest(unittest.TestCase):
    def setUp(self):
        self.cli = Fake(cli=Mock(), __file__=str(Path.cwd() / 'xhs_cli/cli.py'))
        self.auth = Fake(get_saved_cookie_string=Mock(), _extract_browser_cookies=Mock())
        self.cookies = Fake(extract_browser_cookies=Mock())
        self.reading = Fake(save_index_from_notes=Mock())
        self.camoufox = Fake(pkgman=Mock(), fpgen_model=Mock())
        self.providers = [Fake(name=name, version=version, locate_file=Path.cwd().joinpath,
                               entry_points=[Fake(group='console_scripts', name='xhs', value='xhs_cli.cli:cli')])
                          for name, version in bridge.VERSIONS.items()]
        modules = {'camoufox': self.camoufox,
                   'xhs_cli': Fake(cli=self.cli, auth=self.auth, cookies=self.cookies),
                   'xhs_cli.commands': Fake(reading=self.reading)}
        for guard in (patch.dict(sys.modules, modules), patch.object(sys, 'prefix', str(Path.cwd())),
                      patch.object(sys, 'addaudithook'), patch.object(bridge.metadata, 'version', return_value='0.5.9'),
                      patch.object(bridge.metadata, 'distributions', return_value=self.providers)):
            guard.start()
            self.addCleanup(guard.stop)

    def run_cli(self, provider, cursor=''):
        with patch.object(sys, 'argv', ['profile.py', provider, 'a' * 24]), patch.object(sys, 'stdin', io.StringIO(cursor)):
            return bridge.main()

    def test_refuse_mixed_wrong_version_and_arbitrary_commands(self):
        self.assertEqual(self.run_cli('xhs-cli'), 78)
        self.providers.pop()
        self.assertEqual(self.run_cli('xiaohongshu-cli'), 78)
        self.providers[0].version = '99'
        self.assertEqual(self.run_cli('xhs-cli'), 78)
        with self.assertRaises(RuntimeError):
            self.run_cli('login')
        self.cli.cli.main.assert_not_called()

    def test_short_saved_only_and_no_bootstrap(self):
        self.providers.pop()
        self.camoufox.fpgen_model.is_pinned.return_value = False
        self.assertEqual(self.run_cli('xhs-cli'), 78)
        self.cli.cli.main.assert_not_called()
        self.camoufox.fpgen_model.is_pinned.return_value = True
        self.assertEqual(self.run_cli('xhs-cli'), 0)
        self.camoufox.pkgman.camoufox_path.assert_called_with(download_if_missing=False)
        self.assertIs(self.cli.get_cookie_string(), self.auth.get_saved_cookie_string.return_value)
        self.auth.get_saved_cookie_string.return_value = None
        with self.assertRaises(bridge.SessionRequired):
            self.cli.get_cookie_string()
        with self.assertRaises(bridge.SessionRequired):
            self.auth._extract_browser_cookies()
        with self.assertRaises(RuntimeError):
            self.run_cli('xhs-cli', 'next')
        self.cli.cli.main.assert_called_once_with(args=['user-posts', 'a' * 24, '--json'], standalone_mode=False)

    def test_long_no_browser_refresh_or_index(self):
        self.providers.pop(0)
        write_index = self.reading.save_index_from_notes
        self.assertEqual(self.run_cli('xiaohongshu-cli', '--invalid'), 0)
        self.cli.cli.main.assert_called_once_with(args=['user-posts', 'a' * 24, '--json', '--cursor=--invalid'],
                                              standalone_mode=False)
        with self.assertRaises(bridge.SessionRequired):
            self.cookies.extract_browser_cookies('auto')
        self.reading.save_index_from_notes([])
        write_index.assert_not_called()


class ProcessTest(unittest.TestCase):
    def test_red_cli_to_isolated_python_and_back(self):
        # No pip or network: create only a disposable interpreter and a hand-written test double.
        base = Path(os.environ.get('KPR_XHS_TEST_ROOT', path.parents[1] / 'tests' / '.tmp')).resolve()
        base.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=base, prefix='red-cli 测试 ') as folder:
            root = Path(folder)
            venv.EnvBuilder(with_pip=False, symlinks=os.name != 'nt').create(root)
            site = root / ('Lib' if os.name == 'nt' else f'lib/python{sys.version_info.major}.{sys.version_info.minor}') / 'site-packages'
            dist = site / 'xiaohongshu_cli-0.6.4.dist-info'
            dist.mkdir()
            (dist / 'METADATA').write_text('Name: xiaohongshu-cli\nVersion: 0.6.4\n')
            (dist / 'entry_points.txt').write_text('[console_scripts]\nxhs = xhs_cli.cli:cli\n')
            package = site / 'xhs_cli'
            (package / 'commands').mkdir(parents=True)
            for name in ('__init__.py', 'cookies.py', 'commands/__init__.py', 'commands/reading.py'):
                (package / name).touch()
            (package / 'cli.py').write_text('''
import json, os, sys
from .commands import reading

class cli:
    @staticmethod
    def main(args, standalone_mode):
        assert not standalone_mode and sys.flags.isolated
        assert args[:3] == ['user-posts', 'a' * 24, '--json']
        assert not os.getenv('NOTION_API_KEY') and 'SECRET' not in ' '.join(sys.argv)
        reading.save_index_from_notes([])
        more = len(args) == 3
        if not more:
            assert args[3:] == ['--cursor=SECRET&next']
        note = {'note_id': ('1' if more else '2') * 24, 'display_title': '示例', 'xsec_token': 'SECRET'}
        data = {'notes': [note], 'has_more': more, 'cursor': 'SECRET&next' if more else ''}
        print(json.dumps({'ok': True, 'schema_version': '1', 'data': data}, ensure_ascii=False))
        print('SECRET', file=sys.stderr)
''', encoding='utf8')
            env = {k: os.environ[k] for k in ('PATH', 'SYSTEMROOT') if k in os.environ}
            env.update(KPR_XHS_HOME=folder, KPR_XHS_VENV=folder, HOME=folder, USERPROFILE=folder,
                       TEMP=folder, TMP=folder, NOTION_API_KEY='SECRET')
            result = subprocess.run(['node', str(path.parents[1] / 'red-cli'), 'profile', '--provider',
                                     'xiaohongshu-cli', '--user', 'a' * 24, '--allow-session', '--max-pages', '2'],
                                    cwd=root, env=env, capture_output=True, encoding='utf8', timeout=25)
            self.assertNotIn('SECRET', result.stdout + result.stderr)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            report = json.loads(result.stdout)
            self.assertTrue(report['complete'])
            self.assertEqual((report['pages'], report['count']), (2, 2))
            self.assertEqual(report['notes'][1]['title'], '示例')


if __name__ == '__main__':
    unittest.main()
