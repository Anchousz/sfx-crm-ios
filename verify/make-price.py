# -*- coding: utf-8 -*-
"""Готовит прайс в формате Mac-версии и разбирает его оригинальным кодом.

Формат тот же, что понимает import_prices: первая строка — заголовок,
дальше «название категории», под ней позиции, пустая строка — разделитель.
"""
import json
import os
import sys

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
MAC_SRC = os.environ.get('SFX_MAC_SRC')
if not MAC_SRC or not os.path.isdir(MAC_SRC):
    sys.exit('Укажите путь к исходникам Mac-версии в SFX_MAC_SRC')
sys.path.insert(0, MAC_SRC)

import excel_io  # noqa: E402

OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
path = os.path.join(OUT, 'price.xlsx')

ROWS = [
    ('Наименование', 'Цена'),
    (None, None),
    ('Оборудование', None),
    ('Дым-машина Antari Z-3000', 4500),
    ('Хейзер', 3800.5),
    ('Жидкость для дыма', 1200),
    (None, None),
    ('Персонал', None),
    ('Постановщик SFX', 12000),
    ('Ассистент пиротехника', 7000),
    (None, None),
    ('Логистика', None),
    ('Километраж', 35),
    ('Погрузка оборудования', 800),
    ('Разгрузка оборудования', 800),
    (None, None),
    ('Категория без позиций', None),
    (None, None),
    ('Прочее', None),
    ('Расходник без цены', None),
    ('Площадь укрытия, кв.м', 250),
]

wb = openpyxl.Workbook()
ws = wb.active
for row in ROWS:
    ws.append(list(row))
wb.save(path)
print('price.xlsx готов')

result = excel_io.import_prices(path)
dump = [{'name': name, 'items': [{'name': n, 'price': p, 'unit': u} for n, p, u in items]}
        for name, items in result]
with open(os.path.join(OUT, 'reference-import.json'), 'w', encoding='utf-8') as f:
    json.dump(dump, f, ensure_ascii=False, indent=1)
print('категорий разобрано:', len(dump))
