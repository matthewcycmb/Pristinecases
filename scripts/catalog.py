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
# The design number identifies one card, never a quantity. Zero skips that add-on.
designs = range(4)
packs = range(4)
case_price_hkd = 299
addon_hkd = 50
path = base / 'data/pristine-cases.csv'
with path.open('w', encoding='utf-8', newline='') as file:
    writer = csv.writer(file)
    writer.writerow(['Handle','Title','Body (HTML)','Vendor','Type','Tags','Published',
                     'Option1 Name','Option1 Value','Option2 Name','Option2 Value',
                     'Option3 Name','Option3 Value','Variant SKU','Variant Inventory Tracker','Variant Inventory Policy',
                     'Variant Fulfillment Service','Variant Price','Variant Requires Shipping',
                     'Variant Taxable','Status'])
    product_info = ['Premium Pokémon iPhone Case',
        '<p>Show your favourite card through a clear polycarbonate iPhone case. The case is HK$299. Add a card for HK$50 and up to three Scarlet ex booster packs for HK$50 each. A case with a card and three packs costs HK$499. Standard shipping in Hong Kong is free. iPhone not included.</p>',
        'Pristine Cases','Phone Cases','Pokémon, Jirachi, Scarlet ex, Clear, iPhone 13, iPhone 14, iPhone 15, iPhone 16, iPhone 17, iPhone 18','TRUE']
    for index, (model, design, pack) in enumerate(product(models, designs, packs)):
        extras = [f'Card design {design}'] if design else []
        if pack:
            # Keep the original single-pack option so existing links and bags still work.
            extras.append('Scarlet ex pack' if pack == 1 else f'{pack} Scarlet ex packs')
        bundle = ' + '.join(extras) or 'Case only'
        sku = f"PC-{models[model]}-CL-D{design}P{pack}"
        price = case_price_hkd + addon_hkd * (bool(design) + pack)
        writer.writerow([handle, *(product_info if index == 0 else [''] * len(product_info)),
                         'Model',model,'Case','Transparent','Bundle',bundle,sku,'','deny','manual',
                         price,'TRUE','TRUE','active' if index == 0 else ''])
print(f'{len(models)} iPhones, {len(models)*len(designs)*len(packs)} case bundles')
