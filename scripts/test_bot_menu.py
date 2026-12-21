import datetime as dt
import importlib.util
import sqlite3
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('views', Path(__file__).with_name('as4_views.py'))
views = importlib.util.module_from_spec(spec)
spec.loader.exec_module(views)


class MenuTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.bot = SimpleNamespace(
            ADMIN=1, WEB='https://otdelki.net/cabinet/',
            MONTH='Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь'.split(),
            today=lambda: dt.date(2026, 12, 21), valid=lambda _: True,
            api=lambda method, **kw: self.calls.append((method, kw)))
        self.db = sqlite3.connect(':memory:')
        self.db.execute('CREATE TABLE clients(uid INTEGER, draft TEXT)')

    def tearDown(self):
        self.db.close()

    def test_all_months_and_year_navigation(self):
        _, rows = views.schedule(self.bot, self.db, 'months:2027', False)
        months = [value for row in rows[1:5] for _, value in row]
        self.assertEqual(months, [f'month:2027-{m:02d}-01' for m in range(1, 13)])
        self.assertEqual(rows[0][0][1], 'months:2026')
        self.assertEqual(rows[0][2][1], 'months:2028')
        with patch.object(views, 'slots', return_value=[]):
            _, december = views.schedule(self.bot, self.db, 'month:2026-12-01', False)
        self.assertEqual(december[0][2][1], 'month:2027-01-01')

    def test_reload_removes_reply_keyboard_and_shows_inline_menu(self):
        update = dict(message=dict(text='/reload', **{'from': dict(id=2)}, chat=dict(id=2, type='private')))
        self.assertTrue(views.dispatch(self.bot, self.db, update))
        commands = [kw['commands'] for method, kw in self.calls if method == 'setMyCommands']
        self.assertTrue(commands)
        self.assertTrue(all(c == [dict(command='reload', description='Перезагрузить')] for c in commands))
        messages = [kw for method, kw in self.calls if method == 'sendMessage']
        self.assertTrue(messages[0]['reply_markup']['remove_keyboard'])
        self.assertIn('inline_keyboard', messages[-1]['reply_markup'])
        self.assertNotIn('keyboard', messages[-1]['reply_markup'])


if __name__ == '__main__':
    unittest.main()
