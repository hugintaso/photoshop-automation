/**
 * Generic selection for a catalog assembled from user-supplied tables.
 * The core takes display-value tables and never writes back to its inputs.
 */
var PLAN_PRODUCTS = ['issue','source_id','group','status','number','title','subtitle','price','time'];
var PLAN_PAGES = ['page','capacity','group','variant'];
var PLAN_PLACEMENTS = ['page','slot','source_id'];

function catalogPlanTable_(rows, header, label) {
  if (!Array.isArray(rows) || !rows.length ||
      rows[0].map(String).join(',') !== header.join(',')) {
    throw new Error(label + ': unexpected header.');
  }
  return rows.slice(1).map(function(row) {
    if (!Array.isArray(row) || row.length !== header.length) throw new Error(label + ': wrong column count.');
    return row.map(function(cell) { return String(cell).trim(); });
  }).filter(function(row) { return row.some(Boolean); });
}

function catalogPlanInteger_(value, max) {
  return /^[1-9][0-9]*$/.test(value) && Number(value) <= max;
}

function catalogPlanSelection(productsValues, pagesValues, placementValues, currentIssue, fallbackIssues) {
  var issue = String(currentIssue).trim();
  if (!catalogPlanInteger_(issue, 999999)) throw new Error('Settings B1: enter the current issue number.');
  issue = Number(issue);
  var products = new Map(), numbers = new Set(), pages = new Map();
  var fallback = String(fallbackIssues == null ? "" : fallbackIssues).trim();
  var allowed = [issue];
  if (fallback) fallback.split(",").forEach(function(raw) {
    var value = raw.trim(), key = Number(value);
    if (!catalogPlanInteger_(value, 999999) || key >= issue || allowed.indexOf(key) >= 0) {
      throw new Error("Settings B2: enter distinct earlier issue numbers or leave blank.");
    }
    allowed.push(key);
  });
  catalogPlanTable_(productsValues, PLAN_PRODUCTS, 'Products').forEach(function(r) {
    if (!catalogPlanInteger_(r[0], 999999) || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(r[1]) ||
        !r[2] || !/^(active|unavailable)$/.test(r[3]) || !r[4] || !r[5]) {
      throw new Error('Products: invalid issue, ID, group, status, number or title.');
    }
    if (products.has(r[1]) || numbers.has(r[4])) throw new Error('Products: duplicate ID or number.');
    var product = {issue:Number(r[0]), id:r[1], group:r[2], status:r[3], fields:r.slice(4)};
    products.set(product.id, product);
    numbers.add(r[4]);
  });
  catalogPlanTable_(pagesValues, PLAN_PAGES, 'Pages').forEach(function(r) {
    if (!catalogPlanInteger_(r[0], 999) || !catalogPlanInteger_(r[1], 99) ||
        (r[3] && !/^-[A-Za-z0-9_-]{1,24}$/.test(r[3]))) throw new Error('Pages: invalid page, capacity or variant.');
    if (pages.has(r[0])) throw new Error('Pages: duplicate page.');
    pages.set(r[0], {page:r[0], group:r[2], variant:r[3], slots:Array(Number(r[1])).fill(null)});
  });
  if (!pages.size) throw new Error('Pages: no pages defined.');

  var used = new Set(), changes = [];
  var placements = placementValues || [PLAN_PLACEMENTS];
  catalogPlanTable_(placements, PLAN_PLACEMENTS, 'Placements').forEach(function(r) {
    var p = pages.get(r[0]), product = products.get(r[2]), slot = Number(r[1])-1;
    if (!p || !catalogPlanInteger_(r[1], p.slots.length) || !product ||
        allowed.indexOf(product.issue) < 0 || (p.group && p.group !== product.group)) {
      throw new Error('Placements: invalid page, slot, product or group.');
    }
    if (p.slots[slot] || used.has(product.id)) throw new Error('Placements: duplicate slot or product.');
    p.slots[slot] = product;
    used.add(product.id);
  });
  var ordered = Array.from(pages.values()).sort(function(a,b) { return a.page-b.page; });
  var candidates = Array.from(products.values()).filter(function(p) { return p.status === 'active'; });
  function take(group) {
    var found;
    allowed.some(function(edition) {
      found = candidates.find(function(p) {
        return p.issue === edition && (!group || group === p.group) && !used.has(p.id);
      });
      return Boolean(found);
    });
    if (found) used.add(found.id);
    return found;
  }

  // Do not return a partial adoption table when an unavailable selected product cannot be replaced.
  ordered.forEach(function(p) {
    p.slots.forEach(function(product, i) {
      if (!product || product.status === 'active') return;
      var replacement = take(p.group);
      if (!replacement) throw new Error('Page ' + p.page + ' slot ' + (i+1) + ': no eligible replacement.');
      p.slots[i] = replacement;
      changes.push({page:p.page,slot:i+1,removed:product.id,replacement:replacement.id});
    });
  });

  // Pages with group constraints get first access to eligible stock. Mixed pages are filled after.
  ordered.filter(function(p){return p.group;}).concat(ordered.filter(function(p){return !p.group;}))
    .forEach(function(p) {
      p.slots.forEach(function(product,i) {
        if (product) return;
        var selected = take(p.group);
        if (!selected) throw new Error('Page ' + p.page + ' slot ' + (i+1) + ': page capacity cannot be filled.');
        p.slots[i] = selected;
      });
    });

  var rows = [['include','page','source_id','number','title','subtitle','price','time','variant']];
  ordered.forEach(function(p) {
    p.slots.forEach(function(product) {
      rows.push(['TRUE', p.page, product.id].concat(product.fields, [p.variant]));
    });
  });
  return {rows:rows, changes:changes};
}

function exportPlannedCatalog() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  function table(name, optional) {
    var sheet = book.getSheetByName(name);
    if (!sheet && optional) return null;
    if (!sheet) throw new Error('Missing sheet: ' + name);
    return sheet.getDataRange().getDisplayValues();
  }
  var settings = book.getSheetByName('Settings');
  if (!settings) throw new Error('Missing sheet: Settings');
  var plan = catalogPlanSelection(table('Products'), table('Pages'), table('Placements',true),
                                  settings.getRange('B1').getDisplayValue(),
                                  settings.getRange('B2').getDisplayValue());
  var files = catalogBuildExports(plan.rows);
  files['selected-products.csv'] = catalogCsv_(plan.rows);
  files['replacements.csv'] = catalogCsv_([['page','slot','removed','replacement']].concat(plan.changes.map(function(c) {
    return [c.page,c.slot,c.removed,c.replacement];
  })));
  catalogShowDownload_(files);
}

if (typeof module !== 'undefined') module.exports = { catalogPlanSelection:catalogPlanSelection };
