/* Bound Google Apps Script. Reads only the active sheet, without Drive access. */
var CATALOG_COLUMNS = ['include', 'page', 'source_id', 'number', 'title', 'subtitle', 'price', 'time', 'variant'];

function catalogBuildExports(values) {
  if (!values.length || values[0].join(',') !== CATALOG_COLUMNS.join(',')) {
    throw new Error('Use the header in examples/selected-products.csv.');
  }
  var pages = {}, order = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i].map(function (s) { return String(s).trim(); });
    if (r.join('') === '' || /^(false|0|no)$/i.test(r[0])) continue;
    if (!/^(true|1|yes)$/i.test(r[0])) throw new Error('Invalid include at row ' + (i + 1));
    var p = r[1], variant = r[8];
    if (!/^[1-9][0-9]{0,2}$/.test(p) || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(r[2]) ||
        !r[3] || !r[4] || (variant && !/^-[A-Za-z0-9_-]{1,24}$/.test(variant))) {
      throw new Error('Invalid required field at row ' + (i + 1));
    }
    if (!pages[p]) { pages[p] = []; order.push(Number(p)); }
    pages[p].push(r);
  }
  if (!order.length) throw new Error('No selected rows.');
  order.sort(function (a, b) { return a - b; });
  var images = [['page','slot','search_key']], layout = {};
  order.forEach(function (p) {
    var rows = pages[p], explicit = rows[0][8];
    if (rows.length > 99 || rows.some(function (r) { return r[8] !== explicit; })) {
      throw new Error('Page ' + p + ' needs one consistent variant.');
    }
    var out = [['slot','number','title','subtitle','price','time','image']];
    rows.forEach(function (r, i) {
      images.push([p, i + 1, r[2] + explicit]);
      out.push([i + 1,r[3],r[4],r[5],r[6],r[7],'product' + (i + 1) + '.png']);
    });
    layout['page-' + p + '.csv'] = catalogCsv_(out);
  });
  layout['image-search.csv'] = catalogCsv_(images);
  return layout;
}

function catalogCsv_(rows) {
  return '\uFEFF' + rows.map(function (r) {
    return r.map(function (value) {
      var s = String(value);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',');
  }).join('\r\n') + '\r\n';
}

function onOpen() {
  var menu = SpreadsheetApp.getUi().createMenu('Catalog tools').addItem('Export selected rows', 'exportCatalog');
  if (typeof exportPlannedCatalog === 'function') menu.addItem('Plan pages and export CSV', 'exportPlannedCatalog');
  menu.addToUi();
}

function exportCatalog() {
  var values = SpreadsheetApp.getActiveSheet().getDataRange().getDisplayValues();
  catalogShowDownload_(catalogBuildExports(values));
}

function catalogShowDownload_(files) {
  var links = Object.keys(files).map(function (name) {
    var data = Utilities.base64Encode(files[name], Utilities.Charset.UTF_8);
    return '<li><a download="' + name + '" href="data:text/csv;charset=utf-8;base64,' + data + '">' + name + '</a></li>';
  }).join('');
  var dialog = HtmlService.createHtmlOutput('<p>Click to download each CSV.</p><ul>' + links + '</ul>');
  SpreadsheetApp.getUi().showModalDialog(dialog, 'Catalog CSV exports');
}
if (typeof module !== 'undefined') module.exports = { catalogBuildExports: catalogBuildExports };
