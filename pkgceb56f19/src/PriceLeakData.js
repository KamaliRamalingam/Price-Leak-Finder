var log = Logger.for('PriceLeakData');

var MAX_ERRORS = 20;
var CHUNK = 1000;

/**
 * Splits CSV text into rows of cells. Handles quoted cells, CRLF line endings, a UTF-8 BOM and the
 * semicolon delimiter that Swedish spreadsheet exports use.
 */
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.substring(1);
  }
  var firstLine = text.substring(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n'));
  var delim = firstLine.indexOf(';') >= 0 && firstLine.indexOf(',') < 0 ? ';' : ',';
  var rows = [];
  var row = [];
  var field = '';
  var inQuotes = false;
  var start = 0;
  var i = 0;
  var n = text.length;
  while (i < n) {
    var ch = text.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (text.charAt(i + 1) === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
      } else {
        field += ch;
      }
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delim || ch === '\n' || ch === '\r') {
      row.push(field);
      field = '';
      if (ch !== delim) {
        rows.push(row);
        row = [];
        if (ch === '\r' && text.charAt(i + 1) === '\n') {
          i++;
        }
      }
      i++;
      continue;
    }
    // Fast path: copy a run of plain characters at once.
    start = i;
    while (i < n) {
      ch = text.charAt(i);
      if (ch === delim || ch === '\n' || ch === '\r' || ch === '"') {
        break;
      }
      i++;
    }
    field += text.substring(start, i);
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return { rows: rows, decimalComma: delim === ';' };
}

function cleanText(value, column, required) {
  var v = value == null ? '' : String(value).trim();
  if (required && v === '') {
    throw new Error(column + ' is empty');
  }
  return v;
}

function parseNumber(value, column, decimalComma) {
  var v = cleanText(value, column, true).replace(/\s/g, '');
  if (decimalComma) {
    v = v.replace(',', '.');
  }
  var num = Number(v);
  if (v === '' || isNaN(num)) {
    throw new Error(column + ' "' + value + '" is not a number');
  }
  return num;
}

/** Discounts may be given as fractions (0.20) or percentages (20); both mean 20%. */
function parseDiscount(value, column, decimalComma) {
  var num = parseNumber(value, column, decimalComma);
  if (num > 1) {
    num = num / 100;
  }
  if (num < 0 || num >= 1) {
    throw new Error(column + ' "' + value + '" must be between 0 and 1 (or 0-100%)');
  }
  return num;
}

function parseDate(value, column) {
  var v = cleanText(value, column, true);
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  var month = m ? Number(m[2]) : 0;
  var day = m ? Number(m[3]) : 0;
  if (!m || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(column + ' "' + value + '" is not a valid date (expected YYYY-MM-DD)');
  }
  return DateTime.fromString(m[1] + '-' + m[2] + '-' + m[3] + 'T00:00:00Z');
}

var SPECS = {
  customers: {
    type: function () {
      return PricingCustomer;
    },
    columns: ['customer_id', 'segment', 'branch', 'rep', 'agreed_discount'],
    toObj: function (get, dc) {
      return PricingCustomer.make({
        id: cleanText(get('customer_id'), 'customer_id', true),
        segment: cleanText(get('segment'), 'segment'),
        branch: cleanText(get('branch'), 'branch'),
        rep: cleanText(get('rep'), 'rep'),
        agreedDiscount: parseDiscount(get('agreed_discount'), 'agreed_discount', dc),
      });
    },
  },
  products: {
    type: function () {
      return PricingProduct;
    },
    columns: ['product_id', 'product_group', 'list_price'],
    toObj: function (get, dc) {
      var price = parseNumber(get('list_price'), 'list_price', dc);
      if (price <= 0) {
        throw new Error('list_price must be greater than 0');
      }
      return PricingProduct.make({
        id: cleanText(get('product_id'), 'product_id', true),
        productGroup: cleanText(get('product_group'), 'product_group', true),
        listPrice: price,
      });
    },
  },
  campaigns: {
    type: function () {
      return PricingCampaign;
    },
    columns: ['product_group', 'start_date', 'end_date', 'extra_discount'],
    toObj: function (get, dc) {
      var group = cleanText(get('product_group'), 'product_group', true);
      var startDate = parseDate(get('start_date'), 'start_date');
      var endDate = parseDate(get('end_date'), 'end_date');
      if (endDate.isBefore(startDate)) {
        throw new Error('end_date is before start_date');
      }
      var id = (group + '_' + startDate.format('yyyyMMdd') + '_' + endDate.format('yyyyMMdd')).replace(/[^A-Za-z0-9_-]+/g, '-');
      return PricingCampaign.make({
        id: id,
        productGroup: group,
        startDate: startDate,
        endDate: endDate,
        extraDiscount: parseDiscount(get('extra_discount'), 'extra_discount', dc),
      });
    },
  },
  invoice_lines: {
    type: function () {
      return PricingInvoiceLine;
    },
    columns: ['line_id', 'date', 'customer_id', 'product_id', 'quantity', 'invoiced_price'],
    toObj: function (get, dc) {
      return PricingInvoiceLine.make({
        id: cleanText(get('line_id'), 'line_id', true),
        invoiceDate: parseDate(get('date'), 'date'),
        customer: { id: cleanText(get('customer_id'), 'customer_id', true) },
        product: { id: cleanText(get('product_id'), 'product_id', true) },
        quantity: parseNumber(get('quantity'), 'quantity', dc),
        invoicedPrice: parseNumber(get('invoiced_price'), 'invoiced_price', dc),
      });
    },
  },
};

function writeChunks(type, objs) {
  for (var s = 0; s < objs.length; s += CHUNK) {
    var b = type.arrayBuilder();
    var end = Math.min(objs.length, s + CHUNK);
    for (var k = s; k < end; k++) {
      b.add(objs[k]);
    }
    type.upsertBatch(b.build());
  }
}

function importCsv(kind, csvText, append) {
  var spec = SPECS[kind];
  if (!spec) {
    throw new Error('Unknown file kind "' + kind + '". Use one of: ' + Object.keys(SPECS).join(', '));
  }
  var type = spec.type();
  var parsed = parseCsv(csvText || '');
  var table = parsed.rows;
  if (table.length === 0) {
    throw new Error('The file is empty.');
  }
  var header = table[0].map(function (h) {
    return String(h).trim().toLowerCase();
  });
  var missing = spec.columns.filter(function (c) {
    return header.indexOf(c) < 0;
  });
  if (missing.length > 0) {
    throw new Error(
      'Missing column(s) in ' + kind + '.csv: ' + missing.join(', ') + '. Expected columns: ' + spec.columns.join(', ')
    );
  }

  var objs = [];
  var errors = [];
  var rowsRead = 0;
  var rejected = 0;
  for (var r = 1; r < table.length; r++) {
    var cells = table[r];
    if (cells.length === 1 && String(cells[0]).trim() === '') {
      continue; // blank line
    }
    rowsRead++;
    var get = function (col) {
      return cells[header.indexOf(col)];
    };
    try {
      objs.push(spec.toObj(get, parsed.decimalComma));
    } catch (e) {
      rejected++;
      if (errors.length < MAX_ERRORS) {
        errors.push('Line ' + (r + 1) + ': ' + e.message);
      }
    }
  }
  if (objs.length === 0) {
    throw new Error(
      'No valid rows found in ' + kind + '.csv, existing data was left unchanged.' + (errors.length ? ' ' + errors[0] : '')
    );
  }

  if (!append) {
    type.removeAll({}, true);
  }
  writeChunks(type, objs);
  log.info('Imported {} {} rows ({} rejected)', objs.length, kind, rejected);

  var counts = recompute();
  return PriceLeakData.ImportResult.make({
    kind: kind,
    rowsRead: rowsRead,
    rowsLoaded: objs.length,
    rowsRejected: rejected,
    errors: errors,
    linesRecomputed: counts.linesRecomputed,
    linesUnmatched: counts.linesUnmatched,
  });
}

function recompute() {
  var campaignsByGroup = {};
  PricingCampaign.fetchObjStream({ include: 'id, productGroup, startDate, endDate, extraDiscount' }).each(function (c) {
    var list = campaignsByGroup[c.productGroup] || (campaignsByGroup[c.productGroup] = []);
    list.push({ id: c.id, start: c.startDate.millis, end: c.endDate.millis, extra: c.extraDiscount || 0 });
  });

  var pending = [];
  var written = 0;
  var unmatched = 0;
  var flush = function () {
    writeChunks(PricingInvoiceLine, pending);
    written += pending.length;
    pending = [];
  };

  PricingInvoiceLine.fetchObjStream({
    include:
      'id, invoiceDate, quantity, invoicedPrice, customer.id, customer.agreedDiscount, product.id, product.productGroup, product.listPrice',
  }).each(function (l) {
    var agreed = l.customer ? l.customer.agreedDiscount : null;
    var listPrice = l.product ? l.product.listPrice : null;
    var group = l.product ? l.product.productGroup : null;
    var fields = {
      id: l.id,
      invoiceDate: l.invoiceDate,
      customer: { id: l.customer.id },
      product: { id: l.product.id },
      quantity: l.quantity,
      invoicedPrice: l.invoicedPrice,
    };
    if (agreed == null || listPrice == null) {
      unmatched++;
    } else {
      var extra = 0;
      var campaignId = null;
      var when = l.invoiceDate.millis;
      (campaignsByGroup[group] || []).forEach(function (c) {
        if (when >= c.start && when <= c.end && c.extra > extra) {
          extra = c.extra;
          campaignId = c.id;
        }
      });
      var expected = listPrice * (1 - agreed - extra);
      fields.productGroup = group;
      fields.listPrice = listPrice;
      fields.agreedDiscount = agreed;
      fields.extraDiscount = extra;
      fields.campaign = campaignId ? { id: campaignId } : null;
      if (expected > 0) {
        fields.expectedPrice = expected;
        fields.gapPct = 1 - l.invoicedPrice / expected;
        fields.leakSek = Math.round(Math.max(0, expected - l.invoicedPrice) * (l.quantity || 0) * 100) / 100;
      }
    }
    pending.push(PricingInvoiceLine.make(fields));
    if (pending.length >= CHUNK) {
      flush();
    }
  });
  flush();
  log.info('Recomputed {} invoice lines ({} unmatched)', written, unmatched);
  return PriceLeakData.ImportResult.make({ linesRecomputed: written, linesUnmatched: unmatched });
}
