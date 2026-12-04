// Day-by-day lead and sale counts for the calendar.
// This does not calculate commission, markup, or pay.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DayCounts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var TZ = 'America/New_York';

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function dateKey(value) {
    var match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value || '').trim());
    return match ? match[1] : '';
  }

  function shiftKey(key, days) {
    var parts = dateKey(key).split('-').map(Number);
    if (!parts[0] || !parts[1] || !parts[2]) return '';
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + (days || 0)));
    return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  }

  function tzOffsetMinutes(date) {
    var dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    var map = {};
    dtf.formatToParts(date).forEach(function (part) { map[part.type] = part.value; });
    var asUTC = Date.UTC(+map.year, +map.month - 1, +map.day, (+map.hour) % 24, +map.minute, +map.second);
    return (asUTC - date.getTime()) / 60000;
  }

  function etDayKey(iso) {
    if (!iso) return '';
    var date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  }

  // Midnight at the start of an Eastern calendar day, as UTC.
  function etDayStartIso(key) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
    if (!match) return '';
    var year = +match[1];
    var month = +match[2];
    var day = +match[3];
    var offset = tzOffsetMinutes(new Date(Date.UTC(year, month - 1, day, 0, 0)));
    var utc = Date.UTC(year, month - 1, day, 0, 0) - offset * 60000;
    offset = tzOffsetMinutes(new Date(utc));
    return new Date(Date.UTC(year, month - 1, day, 0, 0) - offset * 60000).toISOString();
  }

  function baseJobNumber(jobNumber) {
    return String(jobNumber || '').trim().replace(/\s*LTG$/i, '').trim().toLowerCase();
  }

  function isCancelled(row) {
    if (!row) return false;
    return row.is_cancelled === true || row.is_cancelled === 'true' || row.is_cancelled === 1 || row.is_cancelled === '1';
  }

  function productKey(product) {
    return product === 'roofline' ? 'roofline' : 'leaffilter';
  }

  function productLabel(product) {
    return productKey(product) === 'roofline' ? 'Lighting' : 'LeafFilter';
  }

  function matchesProduct(row, filter) {
    if (!filter || filter === 'all') return true;
    return productKey(row && row.product) === filter;
  }

  function cents(value) {
    var n = Number(String(value == null ? '' : value).replace(/[$,]/g, ''));
    if (!isFinite(n)) return 0;
    return Math.round(n * 100);
  }

  function leadDay(row) {
    var appointed = etDayKey(row && row.appointment_at);
    if (appointed) return appointed;
    return dateKey(row && row.sales_date);
  }

  function isSale(row) {
    return !!(row && row.status === 'sold' && !isCancelled(row) && dateKey(row.sales_date));
  }

  function emptyDay() {
    return { leads: 0, sales: 0, dollars: 0 };
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function weekday(key) {
    return new Date(key + 'T12:00:00Z').getUTCDay();
  }

  function monthPrefix(year, month) {
    return year + '-' + pad(month) + '-';
  }

  function visibleRange(year, month) {
    var first = monthPrefix(year, month) + '01';
    var last = monthPrefix(year, month) + pad(daysInMonth(year, month));
    var start = shiftKey(first, -weekday(first));
    var end = shiftKey(last, 6 - weekday(last));
    return {
      start: start,
      end: end,
      appointmentFrom: etDayStartIso(start),
      appointmentTo: etDayStartIso(shiftKey(end, 1))
    };
  }

  function reasonLabel(row) {
    var reason = row && row.not_sold_reasons;
    if (!reason) return '';
    if (Array.isArray(reason)) return (reason[0] && reason[0].label) || '';
    return reason.label || '';
  }

  function resultLabel(row) {
    if (!row) return '';
    if (row.status === 'sold' && isCancelled(row)) return 'Cancelled';
    if (row.status === 'sold') return 'Sold';
    if (row.status === 'not_sold') return 'Not sold';
    if (row.status === 'pending') return 'Pending';
    return row.status ? String(row.status) : '';
  }

  function appointmentLabel(row) {
    if (!row || !row.appointment_at) return '';
    var date = new Date(row.appointment_at);
    if (isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', {
      timeZone: TZ,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(date);
  }

  function salesDateLabel(row) {
    var key = dateKey(row && row.sales_date);
    if (!key) return '';
    var date = new Date(key + 'T12:00:00Z');
    if (isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    }).format(date);
  }

  // Result lists never show a customer name, even when an older row still has one.
  function displayName(row) {
    var when = appointmentLabel(row) || salesDateLabel(row);
    var job = baseJobNumber(row && row.job_number);
    var bits = [];
    if (when) bits.push(when);
    if (job) bits.push('Job #' + job);
    return bits.join(' · ') || 'Appointment';
  }

  function etTime(iso) {
    if (!iso) return '';
    var date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', {
      timeZone: TZ,
      hour: 'numeric',
      minute: '2-digit'
    }).format(date);
  }

  function roundRate(sales, leads) {
    if (!leads) return null;
    return Math.round((sales / leads) * 1000) / 10;
  }

  function buildCalendar(rows, options) {
    var opts = options || {};
    var year = opts.year;
    var month = opts.month;
    var product = opts.product || 'all';
    var today = opts.today || '';
    var selected = opts.selected || '';
    var filtered = (rows || []).filter(function (row) { return row && matchesProduct(row, product); });
    var days = {};
    var seenLeads = {};

    function bucket(key) {
      if (!days[key]) days[key] = emptyDay();
      return days[key];
    }

    filtered.forEach(function (row) {
      var day = leadDay(row);
      if (!day) return;
      var job = baseJobNumber(row.job_number);
      var id = job ? (day + '|job|' + job) : (day + '|row|' + (row.id || ''));
      if (seenLeads[id]) return;
      seenLeads[id] = true;
      bucket(day).leads += 1;
    });

    var saleGroups = {};
    var looseSales = [];
    filtered.forEach(function (row) {
      if (!isSale(row)) return;
      var day = dateKey(row.sales_date);
      var amount = cents(row.sale_amount);
      var job = baseJobNumber(row.job_number);
      if (!job) {
        looseSales.push({ day: day, cents: amount });
        return;
      }
      var group = saleGroups[job];
      if (!group) saleGroups[job] = { day: day, cents: amount };
      else {
        group.cents += amount;
        if (day < group.day) group.day = day;
      }
    });
    Object.keys(saleGroups).forEach(function (job) {
      var group = saleGroups[job];
      var cell = bucket(group.day);
      cell.sales += 1;
      cell.dollars = (cents(cell.dollars) + group.cents) / 100;
    });
    looseSales.forEach(function (sale) {
      var cell = bucket(sale.day);
      cell.sales += 1;
      cell.dollars = (cents(cell.dollars) + sale.cents) / 100;
    });

    var prefix = monthPrefix(year, month);
    var totals = { leads: 0, sales: 0, dollars: 0, closeRate: null };
    var series = [];
    var dim = daysInMonth(year, month);
    for (var dayNum = 1; dayNum <= dim; dayNum++) {
      var key = prefix + pad(dayNum);
      var cell = days[key] || emptyDay();
      series.push({ date: key, leads: cell.leads, sales: cell.sales, dollars: cell.dollars });
      totals.leads += cell.leads;
      totals.sales += cell.sales;
      totals.dollars = (cents(totals.dollars) + cents(cell.dollars)) / 100;
    }
    totals.closeRate = roundRate(totals.sales, totals.leads);

    var first = prefix + '01';
    var last = prefix + pad(dim);
    var cursor = shiftKey(first, -weekday(first));
    var end = shiftKey(last, 6 - weekday(last));
    var weeks = [];
    while (cursor && cursor <= end) {
      var week = [];
      for (var i = 0; i < 7; i++) {
        var info = days[cursor] || emptyDay();
        week.push({
          date: cursor,
          inMonth: cursor.indexOf(prefix) === 0,
          leads: info.leads,
          sales: info.sales,
          dollars: info.dollars,
          isToday: cursor === today,
          selected: cursor === selected
        });
        cursor = shiftKey(cursor, 1);
      }
      weeks.push(week);
    }

    var detail = [];
    if (selected) {
      filtered.forEach(function (row) {
        var onLead = leadDay(row) === selected;
        var onSale = isSale(row) && dateKey(row.sales_date) === selected;
        var cancelledHere = row.status === 'sold' && isCancelled(row) && (onLead || dateKey(row.sales_date) === selected);
        if (!onLead && !onSale && !cancelledHere) return;
        var when = row.appointment_at ? new Date(row.appointment_at).getTime() : NaN;
        detail.push({
          id: row.id || '',
          name: displayName(row),
          product: productKey(row.product),
          productLabel: productLabel(row.product),
          resultLabel: resultLabel(row),
          reason: reasonLabel(row),
          amount: row.status === 'sold' && !isCancelled(row) ? cents(row.sale_amount) / 100 : null,
          time: etTime(row.appointment_at),
          sortTime: isNaN(when) ? Infinity : when
        });
      });
      detail.sort(function (a, b) {
        if (a.sortTime !== b.sortTime) return a.sortTime - b.sortTime;
        if (a.name !== b.name) return a.name < b.name ? -1 : 1;
        if (a.productLabel !== b.productLabel) return a.productLabel < b.productLabel ? -1 : 1;
        return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
      });
    }

    var titleDate = new Date(Date.UTC(year, month - 1, 1));
    var title = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric'
    }).format(titleDate);

    return {
      title: title,
      year: year,
      month: month,
      product: product,
      today: today,
      selected: selected,
      days: days,
      weeks: weeks,
      series: series,
      totals: totals,
      detail: detail
    };
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function formatDollars(amount) {
    var centsValue = cents(amount);
    var negative = centsValue < 0;
    var abs = Math.abs(centsValue);
    var whole = Math.floor(abs / 100);
    var frac = abs % 100;
    var text = whole.toLocaleString('en-US');
    if (frac) text += '.' + pad(frac);
    return (negative ? '-$' : '$') + text;
  }

  function formatRate(rate) {
    if (rate == null) return '—';
    var text = (Math.round(rate * 10) / 10).toFixed(1);
    if (/\.0$/.test(text)) text = text.slice(0, -2);
    return text + '%';
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  function dayHeading(key) {
    if (!key) return 'Tap a day';
    var date = new Date(key + 'T12:00:00Z');
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'long',
      month: 'short',
      day: 'numeric'
    }).format(date);
  }

  function barHeight(value, max) {
    if (!value || !max) return 0;
    return Math.max(4, Math.round((value / max) * 72));
  }

  function renderCalendar(model) {
    var data = model || {};
    var product = data.product || 'all';
    var totals = data.totals || emptyDay();
    var prodBtn = function (value, label) {
      var on = product === value ? ' on' : '';
      return '<button type="button" class="cal-prod' + on + '" onclick="setDayCalProduct(\'' + value + '\')">' + label + '</button>';
    };
    var html = '<div class="cal-wrap">';
    html += '<div class="cal-nav">';
    html += '<button type="button" aria-label="Previous month" onclick="shiftDayCalendar(-1)">‹</button>';
    html += '<h2>' + esc(data.title || '') + '</h2>';
    html += '<button type="button" aria-label="Next month" onclick="shiftDayCalendar(1)">›</button>';
    html += '</div>';
    html += '<div class="cal-prods" role="radiogroup" aria-label="Product">';
    html += prodBtn('all', 'All');
    html += prodBtn('leaffilter', 'LeafFilter');
    html += prodBtn('roofline', 'Lighting');
    html += '</div>';
    html += '<div class="cal-totals">';
    html += '<div class="cal-stat"><b>' + totals.leads + '</b><span>Leads</span></div>';
    html += '<div class="cal-stat"><b>' + totals.sales + '</b><span>Sales</span></div>';
    html += '<div class="cal-stat"><b>' + formatRate(totals.closeRate) + '</b><span>Close rate</span></div>';
    html += '<div class="cal-stat"><b>' + formatDollars(totals.dollars || 0) + '</b><span>Sold</span></div>';
    html += '</div>';
    html += '<div class="cal-weekdays" aria-hidden="true"><div>S</div><div>M</div><div>T</div><div>W</div><div>T</div><div>F</div><div>S</div></div>';
    (data.weeks || []).forEach(function (week) {
      html += '<div class="cal-week">';
      week.forEach(function (cell) {
        var classes = ['cal-day'];
        if (!cell.inMonth) classes.push('cal-out');
        if (cell.sales > 0) classes.push('cal-sale');
        if (cell.isToday) classes.push('cal-today');
        if (cell.selected) classes.push('cal-on');
        var label = dayHeading(cell.date) + ', ' + plural(cell.leads, 'lead') + ', ' + plural(cell.sales, 'sale');
        html += '<button type="button" class="' + classes.join(' ') + '" onclick="selectDayCalendar(\'' + cell.date + '\')" aria-label="' + esc(label) + '"' + (cell.selected ? ' aria-pressed="true"' : '') + '>';
        html += '<div class="cal-num">' + Number(cell.date.slice(8, 10)) + '</div>';
        html += '<div class="cal-count">' + cell.leads + '</div>';
        html += '<div class="cal-count cal-sold">' + cell.sales + '</div>';
        html += '</button>';
      });
      html += '</div>';
    });
    html += '<p class="cal-key">Middle number is leads. Bottom number is sales. Green days have a sale.</p>';
    html += '<div id="calDetail" class="cal-detail">';
    html += '<h3>' + esc(dayHeading(data.selected)) + '</h3>';
    var detail = data.detail || [];
    if (!detail.length) html += '<p class="cal-empty">No leads this day.</p>';
    detail.forEach(function (item) {
      var result = item.resultLabel || '';
      var resultClass = result === 'Sold' ? 'sold' : result === 'Pending' ? 'pending' : 'not_sold';
      var bits = [];
      if (item.time) bits.push(esc(item.time));
      bits.push(esc(item.productLabel || ''));
      var resultText = result;
      if (result === 'Not sold' && item.reason) resultText += ' · ' + item.reason;
      if (result === 'Sold' && item.amount != null) resultText += ' · ' + formatDollars(item.amount);
      bits.push('<span class="cal-result ' + resultClass + '">' + esc(resultText) + '</span>');
      html += '<div class="cal-lead">';
      html += '<div class="cal-name">' + esc(item.name) + '</div>';
      html += '<div class="cal-meta">' + bits.join(' · ') + '</div>';
      html += '</div>';
    });
    html += '</div>';

    var max = 0;
    (data.series || []).forEach(function (point) {
      if (point.leads > max) max = point.leads;
      if (point.sales > max) max = point.sales;
    });
    html += '<div class="cal-chart">';
    html += '<div class="cal-legend"><i class="cal-swatch leads"></i> Leads <i class="cal-swatch sales"></i> Sales <span class="cal-swipe">Swipe</span></div>';
    html += '<div class="cal-bars" aria-label="Leads and sales each day">';
    (data.series || []).forEach(function (point) {
      html += '<div class="cal-col">';
      html += '<div class="cal-pair">';
      html += '<span class="bar leads" style="height:' + barHeight(point.leads, max) + 'px"></span>';
      html += '<span class="bar sales" style="height:' + barHeight(point.sales, max) + 'px"></span>';
      html += '</div>';
      html += '<div class="cal-d">' + Number(point.date.slice(8, 10)) + '</div>';
      html += '</div>';
    });
    html += '</div></div></div>';
    return html;
  }

  return {
    etDayKey: etDayKey,
    etDayStartIso: etDayStartIso,
    visibleRange: visibleRange,
    buildCalendar: buildCalendar,
    renderCalendar: renderCalendar,
    formatDollars: formatDollars
  };
});
