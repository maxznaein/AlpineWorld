"""Fast tests for the tool itself, no rendering and no game-server connection."""
from pathlib import Path
from unittest import TestCase,main
from unittest.mock import patch
import tempfile
from types import SimpleNamespace
import json
import robot

class RobotTests(TestCase):
    def test_matrix(self):
        mountains=[{'n':i,'runs':['a','b','c','d','e','f','g']} for i in range(16)]
        modes=['free','race','slalom','downhill','glade','cross','bumps','park']
        matrix=robot.schedule(mountains,modes)
        self.assertEqual(len(matrix),336)
        self.assertEqual(len(set(matrix)),336)
        for p in range(16):
            for r in range(7):
                self.assertIn((p,r,'free',False),matrix)
                self.assertIn((p,r,'free',True),matrix)
            self.assertEqual({m for n,r,m,b in matrix if n==p},set(modes))
        self.assertEqual(robot.schedule(mountains,modes,True),[(0,0,'free',False),(15,6,'free',True)])
    def test_script_replacement_does_not_cut_pair_markup_literal(self):
        shell='<main></main><script>sw()</script><script></script><script>const x="<script>pair<\\/script>";game()</script></body>'
        got=robot.observed_shell(shell)
        self.assertEqual(got,'<main></main><script>sw()</script><script></script><script src="/robot-bundle.js"></script></body>')
    def test_mountain_count_varies(self):
        p=[{'n':0,'runs':['a']},{'n':1,'runs':['a','b','c']}]
        rows=robot.schedule(p,['free','race'])
        self.assertEqual(len(rows),10)
        self.assertTrue(all(r<len(p[n]['runs']) for n,r,_,_ in rows))
    def test_local_boundaries(self):
        for url in ['http://127.0.0.1:2222/test','data:image/png;base64,iVB','about:blank']:
            self.assertTrue(robot.local(url,2222))
        for url in ['https://example.org/','http://127.0.0.1:2222.example.org','http://127.0.0.1:2223/','http://127.0.0.1:2222@example.org']:
            try:ok=robot.local(url,2222)
            except ValueError:ok=False
            self.assertFalse(ok)
    def test_report_is_incremental(self):
        with tempfile.TemporaryDirectory() as d:
            o=SimpleNamespace(mode='quick',groups=['pistes'],quality='eco',out=d,mountain=None)
            bot=robot.Bot(None,3456,o);bot.epoch='test'
            self.assertTrue(bot.case('pass',lambda:1))
            def fail():raise RuntimeError('no way out')
            self.assertFalse(bot.case('fail',fail))
            bot.label='same';bot.note('finding','skier under snow');bot.note('finding','skier under snow')
            report=json.loads(bot.path.read_text())
            self.assertEqual([c['status'] for c in report['cases']],['passed','failed'])
            self.assertEqual(len(report['findings']),2);self.assertFalse(report['complete'])

if __name__=='__main__':main()
