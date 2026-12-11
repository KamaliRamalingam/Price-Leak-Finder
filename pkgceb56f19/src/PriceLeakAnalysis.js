var MAX_DRILL_DOWN_LINES = 1000;

function round2(value) {
  return Math.round(value * 100) / 100;
}

function thresholdOf(criteria) {
  return criteria && criteria.threshold != null ? criteria.threshold : PriceLeakAnalysis.DEFAULT_THRESHOLD;
}

/** Lines that can be checked (they have an expected price) and match the controller's filters. */
function scopeFilter(criteria) {
  var f = Filter.exists('expectedPrice');
  if (!criteria) {
    return f;
  }
  if (criteria.rep) {
    f = f.and().eq('customer.rep', criteria.rep);
  }
  if (criteria.branch) {
    f = f.and().eq('customer.branch', criteria.branch);
  }
  if (criteria.segment) {
    f = f.and().eq('customer.segment', criteria.segment);
  }
  if (criteria.productGroup) {
    f = f.and().eq('productGroup', criteria.productGroup);
  }
  if (criteria.startDate) {
    f = f.and().ge('invoiceDate', criteria.startDate);
  }
  if (criteria.endDate) {
    f = f.and().lt('invoiceDate', criteria.endDate.plusDays(1)); // end day is inclusive
  }
  return f;
}

function flaggedFilter(criteria) {
  return scopeFilter(criteria).and().gt('gapPct', thresholdOf(criteria));
}

function addTo(map, key, leak) {
  var k = key || '(none)';
  var g = map[k] || (map[k] = { label: k, leakSek: 0, flaggedLines: 0 });
  g.leakSek += leak;
  g.flaggedLines++;
}

/** Group totals, largest leak first (or by label when `byLabel` is true, e.g. for months). */
function toGroupTotals(map, byLabel) {
  var rows = Object.keys(map).map(function (k) {
    return map[k];
  });
  rows.sort(function (a, b) {
    if (byLabel) {
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    }
    return b.leakSek - a.leakSek;
  });
  var b = PriceLeakAnalysis.GroupTotal.arrayBuilder();
  rows.forEach(function (g) {
    b.add(
      PriceLeakAnalysis.GroupTotal.make({
        label: g.label,
        leakSek: Math.round(g.leakSek * 100) / 100,
        flaggedLines: g.flaggedLines,
      })
    );
  });
  return b.build();
}

function analyze(criteria) {
  var byCustomer = {};
  var byRep = {};
  var byGroup = {};
  var byMonth = {};
  var totalLeak = 0;
  var flaggedCount = 0;

  PricingInvoiceLine.fetchObjStream({
    filter: flaggedFilter(criteria),
    include:
      'invoiceDate, gapPct, leakSek, productGroup, agreedDiscount, customer.id, customer.segment, customer.branch, customer.rep',
  }).each(function (l) {
    var leak = l.leakSek || 0;
    var c = l.customer;
    var row =
      byCustomer[c.id] ||
      (byCustomer[c.id] = {
        customerId: c.id,
        segment: c.segment,
        branch: c.branch,
        rep: c.rep,
        agreedDiscount: l.agreedDiscount,
        flaggedLines: 0,
        totalLeakSek: 0,
        gapSum: 0,
      });
    row.flaggedLines++;
    row.totalLeakSek += leak;
    row.gapSum += l.gapPct;
    addTo(byRep, c.rep, leak);
    addTo(byGroup, l.productGroup, leak);
    addTo(byMonth, l.invoiceDate.toString().substring(0, 7), leak);
    totalLeak += leak;
    flaggedCount++;
  });

  var ids = Object.keys(byCustomer);
  var reviewed = {};
  var statusById = {};
  if (ids.length > 0) {
    PricingCustomer.Review.fetchObjStream({ filter: Filter.intersects('id', ids), include: 'id, reviewed, status' }).each(function (r) {
      var status = r.status || (r.reviewed ? 'in_review' : 'new');
      statusById[r.id] = status;
      if (status !== 'new') {
        reviewed[r.id] = true;
      }
    });
  }

  var rows = ids.map(function (id) {
    return byCustomer[id];
  });
  rows.sort(function (a, b) {
    return b.totalLeakSek - a.totalLeakSek;
  });
  var reviewedCount = 0;
  var customers = PriceLeakAnalysis.CustomerRow.arrayBuilder();
  rows.forEach(function (r) {
    if (reviewed[r.customerId]) {
      reviewedCount++;
    }
    customers.add(
      PriceLeakAnalysis.CustomerRow.make({
        customerId: r.customerId,
        segment: r.segment,
        branch: r.branch,
        rep: r.rep,
        agreedDiscount: r.agreedDiscount,
        flaggedLines: r.flaggedLines,
        totalLeakSek: Math.round(r.totalLeakSek * 100) / 100,
        avgGapPct: r.gapSum / r.flaggedLines,
        reviewed: reviewed[r.customerId] === true,
        status: statusById[r.customerId] || 'new',
      })
    );
  });

  var totalInvoicedSek = 0;
  var scopeCustomers = {};
  PricingInvoiceLine.fetchObjStream({
    filter: scopeFilter(criteria),
    include: 'invoicedPrice, quantity, customer.id',
  }).each(function (line) {
    totalInvoicedSek += (line.invoicedPrice || 0) * (line.quantity || 0);
    if (line.customer && line.customer.id) {
      scopeCustomers[line.customer.id] = true;
    }
  });
  return PriceLeakAnalysis.Result.make({
    threshold: thresholdOf(criteria),
    totalLeakSek: Math.round(totalLeak * 100) / 100,
    flaggedLineCount: flaggedCount,
    affectedCustomerCount: ids.length,
    reviewedCustomerCount: reviewedCount,
    linesInScope: PricingInvoiceLine.fetchCount({ filter: scopeFilter(criteria) }),
    totalInvoicedSek: round2(totalInvoicedSek),
    customersInScope: Object.keys(scopeCustomers).length,
    customers: customers.build(),
    byRep: toGroupTotals(byRep),
    byProductGroup: toGroupTotals(byGroup),
    byMonth: toGroupTotals(byMonth, true),
  });
}

function flaggedLines(customerId, criteria) {
  var res = PricingInvoiceLine.fetch({
    filter: flaggedFilter(criteria).and().eq('customer.id', customerId),
    include:
      'id, invoiceDate, product.id, productGroup, quantity, listPrice, agreedDiscount, extraDiscount, campaign.id, expectedPrice, invoicedPrice, gapPct, leakSek',
    order: 'descending(leakSek)',
    limit: MAX_DRILL_DOWN_LINES,
  });
  return res.objs || PricingInvoiceLine.arrayBuilder().build();
}

function sortedKeys(set) {
  var b = ArrayType.ofStr().makeBuilder();
  Object.keys(set)
    .sort()
    .forEach(function (k) {
      b.add(k);
    });
  return b.build();
}

function filterOptions() {
  var reps = {};
  var branches = {};
  var segments = {};
  var groups = {};
  PricingCustomer.fetchObjStream({ include: 'rep, branch, segment' }).each(function (c) {
    if (c.rep) reps[c.rep] = true;
    if (c.branch) branches[c.branch] = true;
    if (c.segment) segments[c.segment] = true;
  });
  PricingProduct.fetchObjStream({ include: 'productGroup' }).each(function (p) {
    if (p.productGroup) groups[p.productGroup] = true;
  });

  var first = PricingInvoiceLine.fetch({ include: 'invoiceDate', order: 'invoiceDate', limit: 1 }).objs;
  var last = PricingInvoiceLine.fetch({ include: 'invoiceDate', order: 'descending(invoiceDate)', limit: 1 }).objs;
  var lineCount = PricingInvoiceLine.fetchCount({});
  var checkable = PricingInvoiceLine.fetchCount({ filter: Filter.exists('expectedPrice') });

  return PriceLeakAnalysis.FilterOptions.make({
    reps: sortedKeys(reps),
    branches: sortedKeys(branches),
    segments: sortedKeys(segments),
    productGroups: sortedKeys(groups),
    firstDate: first && first.length ? first[0].invoiceDate : null,
    lastDate: last && last.length ? last[0].invoiceDate : null,
    customerCount: PricingCustomer.fetchCount({}),
    productCount: PricingProduct.fetchCount({}),
    campaignCount: PricingCampaign.fetchCount({}),
    invoiceLineCount: lineCount,
    unmatchedLineCount: lineCount - checkable,
  });
}
