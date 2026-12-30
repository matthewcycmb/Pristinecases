"""Build the Shopify product CSV or export fixed market prices."""
import argparse
import csv
import json
import sys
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
markets = {'USD': 'Pristine United States', 'CAD': 'Pristine Canada'}


def market_price(add_ons):
    return 49 + 10 * add_ons


def variants():
    for model, design, pack in product(models, designs, packs):
        extras = [f'Card design {design}'] if design else []
        if pack:
            # Keep the original single-pack option so existing links and bags still work.
            extras.append('Scarlet ex pack' if pack == 1 else f'{pack} Scarlet ex packs')
        bundle = ' + '.join(extras) or 'Case only'
        sku = f"PC-{models[model]}-CL-D{design}P{pack}"
        add_ons = bool(design) + pack
        yield model, bundle, sku, case_price_hkd + addon_hkd * add_ons, add_ons


def write_products(file):
    writer = csv.writer(file)
    writer.writerow(['Handle','Title','Body (HTML)','Vendor','Type','Tags','Published',
                     'Option1 Name','Option1 Value','Option2 Name','Option2 Value',
                     'Option3 Name','Option3 Value','Variant SKU','Variant Inventory Tracker','Variant Inventory Policy',
                     'Variant Fulfillment Service','Variant Price','Variant Requires Shipping',
                     'Variant Taxable','Status'])
    product_info = ['Premium Pokémon iPhone Case',
        '<p>Show your favourite card through a clear polycarbonate iPhone case. '
        'Choose the case alone or add a card, up to three Scarlet ex booster packs, or both. '
        'iPhone not included.</p>',
        'Pristine Cases','Phone Cases','Pokémon, Jirachi, Scarlet ex, Clear, iPhone 13, iPhone 14, iPhone 15, iPhone 16, iPhone 17, iPhone 18','TRUE']
    for index, (model, bundle, sku, price, _) in enumerate(variants()):
        writer.writerow([handle, *(product_info if index == 0 else [''] * len(product_info)),
                         'Model',model,'Case','Transparent','Bundle',bundle,sku,'','deny','manual',
                         price,'TRUE','TRUE','active' if index == 0 else ''])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    exports = parser.add_mutually_exclusive_group()
    exports.add_argument('--shopify-catalogs', action='store_true',
                         help='Print the fixed-price CSV for Shopify Markets > Catalogs.')
    exports.add_argument('--market-prices', action='store_true',
                        help='Print an offline price reference as CSV and leave the product import unchanged.')
    args = parser.parse_args()
    if args.shopify_catalogs:
        writer = csv.writer(sys.stdout)
        writer.writerow(['Catalog Title','SKU','Handle','Option1 Name','Option1 Value',
                         'Option2 Name','Option2 Value','Option3 Name','Option3 Value',
                         'Fixed Price','Compare At','Published'])
        for title in markets.values():
            for model, bundle, sku, _, add_ons in variants():
                writer.writerow([title,sku,handle,'Model',model,'Case','Transparent',
                                 'Bundle',bundle,f'{market_price(add_ons):.2f}','','TRUE'])
    elif args.market_prices:
        writer = csv.writer(sys.stdout)
        writer.writerow(['SKU', 'Model', 'Bundle', 'HKD', 'USD', 'CAD'])
        for model, bundle, sku, hkd, add_ons in variants():
            # Both markets have the same fixed price in their respective currencies.
            usd = cad = market_price(add_ons)
            writer.writerow([sku, model, bundle, hkd, usd, cad])
    else:
        path = base / 'data/pristine-cases.csv'
        with path.open('w', encoding='utf-8', newline='') as file:
            write_products(file)
        print(f'{len(models)} iPhones, {len(models)*len(designs)*len(packs)} case bundles')
