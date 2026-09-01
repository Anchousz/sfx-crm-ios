# -*- coding: utf-8 -*-
"""Сверяет выгрузку iOS-версии с эталоном Mac-версии ячейка в ячейку."""
import datetime as dt
import os
import sys

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')


def norm_color(color):
    """openpyxl отдаёт '00808080', ExcelJS — 'FF808080': альфа Excel игнорирует."""
    if color is None:
        return None
    rgb = getattr(color, 'rgb', None)
    if not isinstance(rgb, str):
        return None
    return rgb[-6:].upper()


def describe(cell):
    font = cell.font
    fill = cell.fill
    border = cell.border
    value = cell.value
    if isinstance(value, dt.datetime):
        value = ('date', value.date().isoformat())
    elif isinstance(value, float) and value.is_integer():
        value = int(value)
    return {
        'value': value,
        'fmt': cell.number_format,
        'font': (font.name, font.sz, bool(font.b), bool(font.i), norm_color(font.color)),
        'fill': norm_color(fill.fgColor) if fill.patternType else None,
        'border': (
            border.top.style if border.top else None,
            border.bottom.style if border.bottom else None,
        ),
        'align': cell.alignment.horizontal,
    }


def is_intended_date_divergence(ref, ios):
    """Единственное намеренное расхождение с Mac-версией — формат даты.

    Оригинал задаёт свой код DD.MM.YYYY. В Excel DD — день месяца, но
    просмотрщики на телефонах разбирают ту же строку по шаблонам Unicode,
    где DD — день года: 1 сентября показывалось как «244». Строчные тоже
    не годятся, там mm — минуты. Поэтому iOS-версия своего кода не задаёт
    и получает встроенный формат 14 «краткая дата». Значение при этом
    обязано совпадать — иначе это уже не расхождение формата, а ошибка.
    """
    if ref['fmt'] != 'DD.MM.YYYY' or ios['fmt'] != 'mm-dd-yy':
        return False
    return all(ref[k] == ios[k] for k in ref if k != 'fmt')


def load(path):
    sheet = openpyxl.load_workbook(path).active
    cells = {}
    for row in sheet.iter_rows():
        for cell in row:
            info = describe(cell)
            if info['value'] is None and info['fill'] is None and info['border'] == (None, None):
                continue
            cells[cell.coordinate] = info
    # ExcelJS не пишет колонку, чья ширина совпала с defaultColWidth файла,
    # поэтому недостающие ширины добираем из значения по умолчанию.
    default = sheet.sheet_format.defaultColWidth
    widths = {}
    for letter in 'ABCDEF':
        dim = sheet.column_dimensions.get(letter)
        width = dim.width if dim and dim.width else (float(default) if default else None)
        widths[letter] = round(width, 2) if width else None
    return sheet.title, cells, widths


def main():
    ref_path = os.path.join(OUT, 'reference.xlsx')
    ios_path = os.path.join(OUT, 'ios.xlsx')
    for path in (ref_path, ios_path):
        if not os.path.exists(path):
            sys.exit(f'нет файла {path}')

    ref_title, ref_cells, ref_widths = load(ref_path)
    ios_title, ios_cells, ios_widths = load(ios_path)

    problems = []
    if ref_title != ios_title:
        problems.append(f'имя листа: эталон {ref_title!r}, iOS {ios_title!r}')
    if ref_widths != ios_widths:
        problems.append(f'ширины колонок: эталон {ref_widths}, iOS {ios_widths}')

    for coord in sorted(set(ref_cells) | set(ios_cells), key=lambda c: (len(c), c)):
        ref = ref_cells.get(coord)
        ios = ios_cells.get(coord)
        if ref == ios:
            continue
        if ref and ios and is_intended_date_divergence(ref, ios):
            continue
        if ref is None:
            problems.append(f'{coord}: лишняя ячейка в iOS — {ios}')
        elif ios is None:
            problems.append(f'{coord}: нет ячейки в iOS — ожидалось {ref}')
        else:
            diff = {k: (ref[k], ios[k]) for k in ref if ref[k] != ios[k]}
            problems.append(f'{coord}: {diff}')

    print(f'ячеек в эталоне: {len(ref_cells)}, в iOS-выгрузке: {len(ios_cells)}')
    if not problems:
        print('РАСХОЖДЕНИЙ НЕТ — выгрузка совпадает с Mac-версией')
        return 0
    print(f'\nрасхождений: {len(problems)}')
    for problem in problems:
        print(' •', problem)
    return 1


if __name__ == '__main__':
    sys.exit(main())
