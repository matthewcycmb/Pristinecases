# Pristine Phone Case

A clear case starts at **HK$299**, **US$49** or **CA$49**. Choose up to one card and up to three Scarlet ex booster packs. Each card or pack adds HK$50, US$10 or CA$10 in the selected market. Standard shipping is free in Hong Kong, the United States and Canada, with no minimum spend.

| Market | Card | No packs | 1 pack | 2 packs | 3 packs |
| --- | --- | ---: | ---: | ---: | ---: |
| Hong Kong | None | HK$299 | HK$349 | HK$399 | HK$449 |
| Hong Kong | One | HK$349 | HK$399 | HK$449 | HK$499 |
| United States | None | US$49 | US$59 | US$69 | US$79 |
| United States | One | US$59 | US$69 | US$79 | US$89 |
| Canada | None | CA$49 | CA$59 | CA$69 | CA$79 |
| Canada | One | CA$59 | CA$69 | CA$79 | CA$89 |

The builder starts with a sample phone and card. A shopper chooses the model and phone colour, then can add one card design and up to three packs. **No, thanks** skips an add-on at no extra cost. Changing the model resets the remaining choices. Shopify prices the selected variant. The phone colour and chosen card name travel with the order as line properties. A bag link restores the configuration. Links from the retired quantity catalogue can restore the phone and finish while leaving the paid extras unanswered.

On mobile, the photo shrinks as the choices come into view. A single iPhone picker replaces the desktop series tabs and model list. Low stock and sold-out warnings appear when relevant. The shipping cutoff and **Add to Bag** stay at the bottom of the screen through the footer. After all four selections, a second **Add to Bag** appears above Shopify’s accelerated checkout. Both buttons use the same cart request. The eligible wallet depends on the shop, device and browser. The framed preview skips the express checkout area. Check Apple Pay on the storefront itself.

On mobile, **Add to Bag** brings up a confirmation from the bottom with the item, its unit price, **View Bag** and **Checkout**. On desktop it opens the editable bag drawer. The bag icon opens that drawer on either device. All views use Shopify’s cart section for the items, prices and checkout.

**Before public launch**, follow the [owner checklist](LAUNCH.md). The password-protected design uses a labelled sample rating in the express checkout divider. Reset the divider to **OR** before opening the store. The product page calculates its rating from approved reviews.

See the [motion guide](MOTION.md) for the 13 storefront interactions, keyboard controls and reduced motion support.

## 3D packaging preview

The [standalone order viewer](mockup/README.md) builds to `release/pristine-order-3d.html` separately from the Shopify theme. Its iPhone 17e shell is an illustrative fit only. The catalogue still contains the 16 supported models.

## Run the offline preview

From the repository root, build the regular preview and the separate compact layout with Python 3.

```sh
python3 scripts/preview.py data/preview
python3 scripts/preview.py data/preview --compact
python3 scripts/preview.py data/preview --home
```

Open `release/mobile-preview.html` in a browser. Its phone frame uses the theme styles, scripts, assets and saved Hong Kong storefront markup. The local bag is disposable. Live checkout, payment and account settings stay in Shopify.

Open `release/Pristine-Compact-Mobile.html` to try the alternative layout. It opens with the full gallery, reviews, product title and starting price. Scroll down to see a pinned thumbnail, the current choices and the price. Tap the thumbnail to return to the gallery with your choices intact. This version runs locally and uses the full screen on a phone.

Open `release/Pristine-Home-Mobile.html` to review the mobile homepage. It fills the screen on a phone and includes a phone simulator on desktop.

## Check the theme

With Shopify CLI, Python Playwright, Google Chrome and Playwright WebKit installed, run the checks below with `PRISTINE_URL` unset. Build the preview first.

```sh
shopify theme check --path theme
python3 tests/desktop.py
python3 tests/mobile.py
python3 tests/reload_scroll.py
python3 tests/iphone_sizes.py
python3 tests/preview.py file
python3 tests/preview.py home
python3 tests/compact_preview.py
python3 tests/parity.py
python3 tests/gallery.py
python3 tests/phone_scenes.py
python3 tests/navigation.py
python3 tests/feedback.py
python3 tests/tabs_motion.py
python3 tests/bag_motion.py
python3 tests/case_nav.py
python3 tests/selection.py
python3 tests/drawer.py
python3 tests/cart_updates.py
python3 tests/price_labels.py
python3 tests/hk_checkout.py
```

The cart update tests simulate delayed Shopify responses, a stock rejection and a failed add. They check that customers can retry and can only check out with a confirmed total. The price label tests simulate US and Canadian prices locally. Verify each market’s currency, shipping rate and final charges in Shopify before launch.

To test a connected theme, set `PRISTINE_URL` to a private Shopify preview URL in your local shell. Run `python3 tests/storefront.py 390`, `python3 tests/storefront.py 1440`, `python3 tests/optional_extras.py`, `python3 tests/links.py` and `python3 tests/touch.py`. Keep that URL private. Verify checkout and eligible wallets on the actual storefront because the theme preview can block checkout.

## Guest checkout

In Shopify **Settings → Checkout**, leave sign-in optional and accept an email address or a phone number. Require only the last name, omit company and the extra shipping phone number, and keep address line 2 optional for flat and floor details. Use the shipping address for billing by default.

Keep **Validate shipping address** on under **Advanced preferences → Address collection** and **Address autocompletion** on in the checkout editor. Shopify provides autocomplete and basic field checks in Hong Kong. [Detailed correction suggestions vary by country.](https://help.shopify.com/en/manual/checkout-settings/address-collection-preferences)

## Customer emails

Shopify stores both emails separately from the theme. Publishing the theme leaves them unchanged.

- **Messaging → Automations → Recover abandoned checkout** uses one reminder for eligible email subscribers. The custom Liquid block is in `emails/abandoned-checkout.liquid`. Keep Shopify’s unsubscribe footer. The subject and heading are “You forgot something”.
- **Settings → Notifications → Customer notifications → Order confirmation** uses Shopify’s transactional template. To restyle a fresh, unmodified export, run `python3 scripts/order_email.py original.liquid styled.liquid`. Review the diff and preview the output in Shopify before saving. The script keeps Shopify’s payment, delivery and order status logic and applies `emails/order-confirmation.css`.

## Update the catalogue

- Edit `data/iphones.json` to change supported devices or finishes. Run `node scripts/phones.mjs` to regenerate the artwork. The homepage uses `pristine-single.svg` for one large silver case on phones and `pristine-lineup.svg` for three cases on desktop.
- Run `python3 scripts/catalog.py` to regenerate the product CSV. Each of 16 models has 16 variants. Keep the SKU ending `-D0P0` through `-D3P3`. The number after D identifies a single design or zero for no card. P is the pack count from zero to three. Shopify controls prices and stock at checkout.
- Keep the base product prices in HKD. Use the fixed-price catalogs **Pristine United States** (USD) and **Pristine Canada** (CAD) for their respective markets. Run `python3 scripts/catalog.py --shopify-catalogs > release/shopify-catalogs.csv` to generate the 512 catalog rows for Shopify Markets. Review them before importing. The command only creates a local file. Use `python3 scripts/catalog.py --market-prices` to compare all three currencies by SKU.
- The builder loads the first 250 variants up front and requests the rest from `sections/case-variants.liquid`. Keep its page size in sync with `loadMoreBundles` in `assets/pristine.js`.
- In **Online Store → Themes → Customize → Theme settings → Card designs**, set the name and full-card image for each design. All three slots initially use Jirachi ex. Changing the artwork or name does not require a CSV import. Keep the design numbers aligned with fulfilment. The same case and pack may be shared across several SKUs.
- When changing prices, check the product description, FAQs and price copy on the home and product pages. The configurator, starting price, cart and checkout read Shopify variant prices.
- Update the sanitised HTML fixtures in `data/preview` when changing Liquid markup. Rebuild the preview before running the tests.
- The deployable theme is in `theme/`. Keep the product handle `pristine-pokemon-iphone-case` and the Model, Case and Bundle option order in sync with Shopify.
