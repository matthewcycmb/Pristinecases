"""Build the physical Shopify SKUs and supported device list from the supplier fits."""
import csv
import json
from itertools import product
from pathlib import Path

base = Path(__file__).resolve().parents[1]
handle = 'pristine-pokemon-iphone-case'
catalog = json.loads((base / 'data/iphones.json').read_text())
models = {name: name.replace('iPhone ', '').replace(' Pro', 'P').replace(' Max', 'M')
          for name, *_ in catalog['models']}
cards = packs = range(1, 4)
case_price_hkd = 399
path = base / 'data/pristine-cases.csv'
with path.open('w', encoding='utf-8', newline='') as file:
    writer = csv.writer(file)
    writer.writerow(['Handle','Title','Body (HTML)','Vendor','Type','Tags','Published',
                     'Option1 Name','Option1 Value','Option2 Name','Option2 Value',
                     'Option3 Name','Option3 Value','Variant SKU','Variant Inventory Tracker','Variant Inventory Policy',
                     'Variant Fulfillment Service','Variant Price','Variant Requires Shipping',
                     'Variant Taxable','Status'])
    product_info = ['Premium Pokémon iPhone Case',
        '<p>Show your favourite card through a transparent polycarbonate iPhone case. Choose your exact iPhone model and preview your phone colour through the clear case. Each case includes one Jirachi ex card and one Scarlet ex booster pack. Choose up to three of each to build your set.</p>',
        'Pristine Cases','Phone Cases','Pokémon, Jirachi, Scarlet ex, Clear, iPhone 13, iPhone 14, iPhone 15, iPhone 16, iPhone 17, iPhone 18','TRUE']
    for index, (model, card, pack) in enumerate(product(models, cards, packs)):
        bundle = f"{card} card{'s' if card > 1 else ''} + {pack} pack{'s' if pack > 1 else ''}"
        sku = f"PC-{models[model]}-CL-C{card}P{pack}"
        writer.writerow([handle, *(product_info if index == 0 else [''] * len(product_info)),
                         'Model',model,'Case','Transparent','Bundle',bundle,sku,'','deny','manual',
                         case_price_hkd,'TRUE','TRUE','active' if index == 0 else ''])
print(f'{len(models)} iPhones, {len(models)*len(cards)*len(packs)} case bundles')
