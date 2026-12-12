var test = require('node:test');
var assert = require('node:assert/strict');
var coupons = require('../lib/coupons');
var dates = require('../lib/dates');
var inventory = require('../lib/inventory');
var ledger = require('../lib/ledger');
var orders = require('../lib/orders');
var pricing = require('../lib/pricing');
var tax = require('../lib/tax');

test('CURRENT BEHAVIOUR: pricing applies coupon before the HSN GST rate', function () {
  var totals = pricing.computeTotals([
    { id: 1, name: 'Rice', hsn: '1006', price: 200, qty: 2 }
  ], 'WELCOME');

  assert.equal(totals.subtotal, 400);
  assert.equal(totals.discount, 20);
  assert.equal(totals.tax, 19);
  assert.equal(totals.cgst, 9.5);
  assert.equal(totals.sgst, 9.5);
  assert.equal(totals.total, 399);
});

test('CURRENT BEHAVIOUR: coupon validation normalizes codes and checks minimum and expiry', function () {
  assert.equal(coupons.normalizeCode(' save10 '), 'SAVE10');
  assert.equal(coupons.validate('SAVE10', 500).discount, 50);
  assert.equal(coupons.validate('SAVE10', 499).valid, false);
  assert.equal(coupons.validate('DIWALI20', 2000).valid, false);
});

test('CURRENT BEHAVIOUR: tax resolves HSN slabs and falls back for unknown HSN', function () {
  assert.equal(tax.getRateForItem({ hsn: '1006' }), 0.05);
  assert.equal(tax.getRateForItem({ hsn: '9999' }), 0.18);
  assert.equal(tax.getSlabPercent({ gstRate: 12 }), 12);
});

test('CURRENT BEHAVIOUR: inventory subtracts reservations and rejects exact sellable quantity', function () {
  var products = [{ id: 1, name: 'Rice', stock: 10, reserved: 3 }];

  assert.equal(inventory.getSellableStock(products[0]), 7);
  assert.equal(inventory.check(products, [{ id: 1, qty: 6 }]).ok, true);
  assert.equal(inventory.check(products, [{ id: 1, qty: 7 }]).ok, false);
});

test('CURRENT BEHAVIOUR: Khata order charge updates the in-memory customer and enforces credit limit', function () {
  var db = {
    customers: [{
      id: 1,
      name: 'Test Customer',
      creditLimit: 100,
      openingBalance: 10,
      totalBilled: 20,
      totalSettled: 5
    }]
  };

  var charged = ledger.chargeOrderToKhata(db, 1, 50);
  assert.equal(charged.ok, true);
  assert.equal(charged.customer.totalBilled, 70);
  assert.equal(charged.customer.balance, 75);

  var rejected = ledger.chargeOrderToKhata(db, 1, 30);
  assert.equal(rejected.ok, false);
  assert.equal(db.customers[0].totalBilled, 70);
});

test('CURRENT BEHAVIOUR: numeric settlement updates the in-memory ledger and records receipt', function () {
  var db = {
    nextSettlementId: 501,
    settlements: [],
    customers: [{
      id: 1,
      name: 'Test Customer',
      openingBalance: 10,
      totalBilled: 20,
      totalSettled: 5
    }]
  };

  var result = ledger.recordSettlement(db, 1, 15, 'cash', 'Receipt 1');
  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 20);
  assert.equal(result.customer.balance, 10);
  assert.equal(result.settlement.id, 501);
  assert.equal(result.settlement.amount, 15);
  assert.equal(db.settlements.length, 1);
});

test('CURRENT BEHAVIOUR: dates normalize HTML date values and calculate fiscal years', function () {
  assert.equal(dates.normalizeDateKey('2024-03-31'), '31/03/2024');
  assert.equal(dates.getFiscalYear('31/03/2024'), 'FY23-24');
  assert.equal(dates.getFiscalYear('01/04/2024'), 'FY24-25');
});

test('CURRENT BEHAVIOUR: orders add to supplied in-memory data and can be searched', function () {
  var db = { nextOrderId: 1001, orders: [] };
  var order = orders.add(db, {
    date: '13/12/2026',
    customer: 'Test Customer',
    items: [],
    subtotal: 100,
    discount: 0,
    tax: 5,
    total: 105
  });

  assert.equal(order.id, 1001);
  assert.equal(db.nextOrderId, 1002);
  assert.equal(orders.get(db, '1001'), order);
  assert.equal(orders.list(db, { search: 'test customer' }).length, 1);
});
