# Pristine order viewer

The viewer is a standalone HTML file. Open it directly in a browser. It includes the 3D scene, printable faces and a set of stills for browsers without WebGL. Drag to rotate, zoom to inspect, and use the tray to select a piece. The printed items can be flipped. The viewer requires no Shopify session.

Select **Pack the pouch** to watch the case, card, pack and inserts line up and slide through the zip. **Unpacked** reverses that path, even midway through packing. In the packed view, **Flip over** shows the note and coupon. Choose **Case** and then **Insert card** to see the window in use.

The play button gently turns any item in the light. Pause it or drag to take control. Transitions finish immediately when the device requests reduced motion. The motion preview only runs when you press play.

## Rebuild locally

Keep the coupon, thank-you note and supplier specification private. Put these files on the Desktop or pass their directory with `--art`.

- `Pristine-CHP2-Supplier-Spec.pdf`
- `Pristine-Thank-You-140x95mm-A4 (3).pdf`
- `Pristine-100-Off-Preview.png` with the two faces in the supplied 1390 × 460 layout

With Chrome available, run from the repository root in a Python environment with PyMuPDF and Playwright installed.

```sh
npm install --no-save --no-package-lock --prefix mockup three@0.180.0 esbuild@0.28.1
python3 -m playwright install webkit
read -r -s PRISTINE_COUPON
export PRISTINE_COUPON
python3 mockup/build.py
unset PRISTINE_COUPON
python3 tests/order_mockup.py
```

Enter the code printed on the coupon at the read prompt. The generated `release/pristine-order-3d.html` contains the code. The file and its private inputs stay outside the published theme and Git history.

## Guided unboxing

The separate guided viewer opens on the sealed order. **Play unboxing** runs through all six pieces. Use the chapter buttons or arrow keys to inspect an item. **All items** lays everything out and **Pack it up** returns the pieces to the pouch. Drag to turn a piece and pinch or use the zoom controls to read the inserts.

With the same inputs and dependencies, run the following from the repository root.

```sh
read -r -s PRISTINE_COUPON
export PRISTINE_COUPON
python3 mockup/build.py --unbox
unset PRISTINE_COUPON
python3 tests/unboxing.py
```

Open `release/pristine-unboxing.html` directly. Keep this file private as it includes the coupon and both sides of the printed inserts. All assets are embedded. Browsers without WebGL show rendered stills for the chapters. Reduced motion skips the animated transitions.

## Dimensions

The phone envelope follows [Apple’s iPhone 17e specifications](https://www.apple.com/hk/en/iphone-17e/specs/). The display window fits one standard 63 × 88 mm card. The 120 × 220 mm pouch uses the supplier’s vector logo at 37.5 × 10.78 mm, 8.5 mm above its lower edge. The note is 140 × 95 mm. The 90 × 50 mm coupon follows the proposed stock size.

The model assumes clear film on both sides. The booster sits behind the case, with the printed sides of the note and coupon facing the rear. Case tooling, camera opening, pocket depth, pack shape, finish and arrangement are approximations. Verify fit and appearance with a physical sample. The iPhone 17e is absent from the store catalogue. The model does not add a purchasable variant.
