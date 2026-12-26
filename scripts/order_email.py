"""Apply Pristine's order styling to a Shopify notification export, keeping Shopify's transactional logic."""
from pathlib import Path
import re
import sys

CSS = Path(__file__).resolve().parents[1] / 'emails/order-confirmation.css'


def customize(source):
    if '/* Pristine order confirmation.' in source:
        raise ValueError('Use an unmodified copy of the current Shopify notification.')
    if not all(key in source for key in ('order_status_url', 'has_pending_payment', 'buyer_action_required',
                                         'shipping_address', 'order-list__item-title', '</head>')):
        raise ValueError('Expected the Shopify order confirmation notification.')
    source = source.replace('</head>', '<style>\n' + CSS.read_text() + '</style>\n</head>', 1)
    source = source.replace('Thank you for your order!', 'Thank you for your order.')
    source = source.replace("We're getting your order ready to be shipped. We will notify you when it has been sent.",
                            "We’ll let you know when your order is on its way.")
    # Keep the selected finish with each of its own lines, including split deliveries.
    colour = '''{% if line.properties['iPhone colour'] != blank %}
            <span class="order-list__item-variant">iPhone colour · {{ line.properties['iPhone colour'] | escape }}</span><br>
          {% endif %}
          '''
    rows = r'(?m)^(\s*<span class="order-list__item-title">[^\n]*?{{ line_title }}[^\n]*?\n)([ \t]*)'
    source, changed = re.subn(rows, lambda match: match[0] + colour, source)
    if not changed:
        raise ValueError('Review the current notification line markup before updating.')
    return source


if __name__ == '__main__':
    original, destination = map(Path, sys.argv[1:])
    destination.write_text(customize(original.read_text()))
