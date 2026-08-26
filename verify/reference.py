# -*- coding: utf-8 -*-
"""Эталон: выгружает ту же смету оригинальным кодом Mac-версии.

Запускается один раз, результат кладётся рядом с выгрузкой iOS-версии,
после чего compare.py сверяет их ячейка в ячейку.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MAC_SRC = os.environ.get('SFX_MAC_SRC')
if not MAC_SRC or not os.path.isdir(MAC_SRC):
    sys.exit('Укажите путь к исходникам Mac-версии в SFX_MAC_SRC')
sys.path.insert(0, MAC_SRC)

import excel_io  # noqa: E402  (импорт после правки sys.path)
import pdf_io    # noqa: E402
import db        # noqa: E402

with open(os.path.join(HERE, 'fixture.json'), encoding='utf-8') as f:
    fixture = json.load(f)

project = fixture['project']
company = fixture['company']

out_dir = os.path.join(HERE, 'out')
os.makedirs(out_dir, exist_ok=True)

excel_io.export_estimate(os.path.join(out_dir, 'reference.xlsx'), project, company)
print('reference.xlsx готов')

totals = db.project_totals(project['days'], project['tax'])
print('итоги эталона:', json.dumps(totals, ensure_ascii=False))
with open(os.path.join(out_dir, 'reference-totals.json'), 'w', encoding='utf-8') as f:
    json.dump(totals, f, ensure_ascii=False)

pdf_io.export_pdf(os.path.join(out_dir, 'reference.pdf'), project, company, totals)
print('reference.pdf готов')
