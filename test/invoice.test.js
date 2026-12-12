var test = require('node:test');
var assert = require('node:assert/strict');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

test('invoice uses the HSN slab saved on an order item when calculating GST', function () {
  // routes/orders.js saves id, sku, name, hsn, price, and qty; it does not save gstRate.
  var order = {
    id: 1001,
    date: '13/12/2026',
    customer: 'Test Customer',
    status: 'completed',
    paymentMode: 'cash',
    coupon: '',
    items: [{ id: 1, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 100, qty: 1 }]
  };
  var ledgerFigures = pricing.computeTotals(order.items, order.coupon);
  order.subtotal = ledgerFigures.subtotal;
  order.discount = ledgerFigures.discount;
  order.tax = ledgerFigures.tax;
  order.total = ledgerFigures.total;

  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(ledgerFigures.tax, 5);
  assert.equal(ledgerFigures.total, 105);
  assert.equal(invoiceFigures.tax, order.tax);
  assert.equal(invoiceFigures.cgst, 2.5);
  assert.equal(invoiceFigures.sgst, 2.5);
  assert.equal(invoiceFigures.total, order.total);
  assert.equal(invoiceFigures.rows[0].gstPercent, 5);
  assert.equal(invoiceFigures.rows[0].lineTax, 5);
});

test('invoice flat-coupon totals and GST match the order pricing figures', function () {
  var items = [{ id: 2, name: 'Test item', hsn: '1006', gstRate: 5, price: 1000, qty: 1 }];
  var ledgerFigures = pricing.computeTotals(items, 'FLAT50');
  var invoiceFigures = invoice.computeInvoiceFigures({ items: items, coupon: 'FLAT50' });

  assert.equal(ledgerFigures.discount, 50);
  assert.equal(ledgerFigures.tax, 47.5);
  assert.equal(ledgerFigures.total, 997.5);
  assert.equal(invoiceFigures.discount, 50);
  assert.equal(invoiceFigures.tax, ledgerFigures.tax);
  assert.equal(invoiceFigures.total, ledgerFigures.total);
});

test('invoice percentage-coupon totals honor the saved discount and match order pricing', function () {
  var items = [{ id: 3, name: 'Test item', hsn: '1006', gstRate: 5, price: 2000, qty: 1 }];
  var ledgerFigures = pricing.computeTotals(items, 'SAVE10');
  var invoiceFigures = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.equal(ledgerFigures.discount, 150);
  assert.equal(ledgerFigures.tax, 92.5);
  assert.equal(ledgerFigures.total, 1942.5);
  assert.equal(invoiceFigures.tax, ledgerFigures.tax);
  assert.equal(invoiceFigures.discount, ledgerFigures.discount);
  assert.equal(invoiceFigures.total, ledgerFigures.total);
});

test('GST reconciliation reports a match when invoice figures equal the billed order figures', function () {
  var items = [{ id: 4, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 100, qty: 1 }];
  var totals = pricing.computeTotals(items, '');
  var order = {
    id: 1002,
    date: '13/12/2026',
    customer: 'Test Customer',
    coupon: '',
    status: 'completed',
    items: items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
  var result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.rows[0].ledgerTax, 5);
  assert.equal(result.rows[0].invoiceTax, 5);
  assert.equal(result.rows[0].ledgerTotal, 105);
  assert.equal(result.rows[0].invoiceTotal, 105);
  assert.equal(result.rows[0].delta, 0);
  assert.equal(result.rows[0].matched, true);
});

test('printable invoice shows the billed amount without a false reconciliation warning', function () {
  var order = {
    id: 1003,
    date: '13/12/2026',
    customer: 'Test Customer',
    paymentMode: 'cash',
    coupon: '',
    status: 'completed',
    items: [{ id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
    subtotal: 100,
    discount: 0,
    tax: 5,
    total: 105
  };
  var html = invoice.render(order);

  assert.match(html, /105\.00/);
  assert.doesNotMatch(html, /118\.00/);
  assert.match(html, /5%/);
  assert.doesNotMatch(html, /18%/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
