const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const htmlPath = path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
html = html.replace(/<script src="[^"]+"><\/script>\n/g, '');
html = html.replace(/boot\(\);\s*<\/script>/, '</script>');

const dom = new JSDOM(html, {
  url: 'https://sales-tracker-lf.vercel.app/',
  runScripts: 'dangerously',
  pretendToBeVisual: true
});
const window = dom.window;
const document = window.document;

function money(id) {
  return parseFloat(document.getElementById(id).textContent.replace(/[$,]/g, '')) || 0;
}

function clearOverage() {
  window.localStorage.removeItem('cc_overage_pct_leaffilter');
  window.localStorage.removeItem('cc_overage_pct_roofline');
}

function quoteLeafFilter({ feet, sold, fin }) {
  window.setQcProduct('leaffilter');
  window.renderQCItems();
  document.getElementById('qc_0').value = String(feet);
  document.getElementById('qcSoldAt').value = String(sold);
  document.getElementById('qcFinPlan').value = fin || '';
  window.calcQuote();
}

test('overage defaults to 40% for LeafFilter and Lighting', () => {
  clearOverage();
  window.loadOverageSettings();
  assert.equal(window.overagePctFor('leaffilter'), 40);
  assert.equal(window.overagePctFor('roofline'), 40);
  assert.equal(document.getElementById('overageLf').value, '40');
  assert.equal(document.getElementById('overageLtg').value, '40');
});

test('settings save each product overage and reload it', () => {
  clearOverage();
  window.saveOveragePct('leaffilter', '55');
  window.saveOveragePct('roofline', '25.5');
  document.getElementById('overageLf').value = '';
  document.getElementById('overageLtg').value = '';
  window.loadOverageSettings();
  assert.equal(document.getElementById('overageLf').value, '55');
  assert.equal(document.getElementById('overageLtg').value, '25.5');
  assert.equal(window.localStorage.getItem('cc_overage_pct_leaffilter'), '55');
  assert.equal(window.localStorage.getItem('cc_overage_pct_roofline'), '25.5');
});

test('blank or invalid overage stays on the current value, and 0 is kept', () => {
  clearOverage();
  window.saveOveragePct('leaffilter', '40');
  window.saveOveragePct('leaffilter', '');
  assert.equal(window.overagePctFor('leaffilter'), 40);
  window.saveOveragePct('leaffilter', '0');
  assert.equal(window.overagePctFor('leaffilter'), 0);
  window.saveOveragePct('leaffilter', '-5');
  assert.equal(window.overagePctFor('leaffilter'), 0);
  window.saveOveragePct('roofline', '150');
  assert.equal(window.overagePctFor('roofline'), 100);
});

test('above-par commission stays 40% when the opening markup changes', () => {
  clearOverage();
  window.saveOveragePct('leaffilter', '40');
  window.saveOveragePct('roofline', '40');

  // 100 ft of 1st Floor 5" at $39. Retail $3,900. Par $2,535. Sold $4,000 cash.
  // Net after $500 admin = $3,500. Overage = $965. Commission = 8% of par + 40% of overage.
  quoteLeafFilter({ feet: 100, sold: 4000 });
  assert.equal(money('qcComm'), 588.8);
  assert.match(document.getElementById('qcCommTier').textContent, /overage 40%/);

  window.saveOveragePct('leaffilter', '50');
  window.calcQuote();
  assert.equal(money('qcComm'), 588.8);
  assert.match(document.getElementById('qcCommTier').textContent, /overage 40%/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /LeafFilter overage 50%/);

  window.setQcProduct('roofline');
  document.getElementById('qc_0').value = '100';
  document.getElementById('qcSoldAt').value = '6000';
  document.getElementById('qcFinPlan').value = '';
  window.calcQuote();
  // 100 ft at $44 + control box $800 = retail $5,200. Par $3,380.
  // Net $5,500. Overage $2,120. 8% of par + 40% of overage = $1,118.40.
  assert.equal(money('qcComm'), 1118.4);
  assert.match(document.getElementById('qcCommTier').textContent, /overage 40%/);

  window.saveOveragePct('roofline', '25');
  window.calcQuote();
  assert.equal(money('qcComm'), 1118.4);
  assert.match(document.getElementById('qcCommTier').textContent, /overage 40%/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /Lighting overage 25%/);

  window.setQcProduct('leaffilter');
  quoteLeafFilter({ feet: 100, sold: 4000 });
  assert.equal(money('qcComm'), 588.8);
});

test('retail $4,000 sold at $4,500 pays $768 for LeafFilter and Lighting', () => {
  clearOverage();
  window.localStorage.setItem('cc_admin_in_opening', 'false');
  window.saveOveragePct('leaffilter', '25');
  window.saveOveragePct('roofline', '10');

  const leaf = window.saleCommission({ retail: 4000, sold: 4500, financeRatePct: 0, overagePct: 25 });
  const lighting = window.saleCommission({ retail: 4000, sold: 4500, financeRatePct: 0, overagePct: 10 });
  assert.equal(leaf.par, 2600);
  assert.equal(leaf.parComm, 208);
  assert.equal(leaf.effectiveNet, 4000);
  assert.equal(leaf.overage, 1400);
  assert.equal(leaf.overComm, 560);
  assert.equal(leaf.total, 768);
  assert.equal(lighting.total, 768);
  assert.match(leaf.tierLabel, /overage 40%/);
  assert.match(lighting.tierLabel, /overage 40%/);

  // 100 ft of 1st Floor 6" at $40 = retail $4,000.
  window.setQcProduct('leaffilter');
  window.renderQCItems();
  document.getElementById('qc_1').value = '100';
  document.getElementById('qcSoldAt').value = '4500';
  document.getElementById('qcFinPlan').value = '';
  window.calcQuote();
  // (retail $4,000 + $500 admin) × 1.25 = $5,625. PAR + admin stays $3,100.
  assert.equal(money('qcOpening'), 5625);
  assert.equal(money('qcParAdmin'), 3100);
  assert.match(document.getElementById('qcOpeningPct').textContent, /LeafFilter overage 25%/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /\$4,000\.00 \+ \$500 admin/);
  assert.equal(money('qcComm'), 768);
  assert.equal(document.getElementById('qcComm').textContent, '$768.00');
  assert.match(document.getElementById('qcCommTier').textContent, /100\.0% net — at\/above par · overage 40%/);
  assert.equal(document.getElementById('commAmt').value.replace(/[$,]/g, ''), '768.00');

  // 5 control boxes at $800 = retail $4,000. Lighting uses the same commission path.
  window.setQcProduct('roofline');
  document.getElementById('qc_0').value = '0';
  document.getElementById('qc_1').value = '5';
  document.getElementById('qcSoldAt').value = '4500';
  document.getElementById('qcFinPlan').value = '';
  window.calcQuote();
  // (retail $4,000 + $500 admin) × 1.10 = $4,950. PAR + admin stays $3,100.
  assert.equal(money('qcOpening'), 4950);
  assert.equal(money('qcParAdmin'), 3100);
  assert.match(document.getElementById('qcOpeningPct').textContent, /Lighting overage 10%/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /\$4,000\.00 \+ \$500 admin/);
  assert.equal(money('qcComm'), 768);
  assert.equal(document.getElementById('qcComm').textContent, '$768.00');
  assert.match(document.getElementById('qcCommTier').textContent, /overage 40%/);
});

test('finance is removed before overage, and under-par tiers ignore the overage rate', () => {
  clearOverage();
  window.saveOveragePct('leaffilter', '40');
  quoteLeafFilter({ feet: 100, sold: 4000, fin: '1148|1.75' });
  // Finance 1.75% of $4,000 = $70. Net $3,430. Overage $895. Commission $560.80.
  assert.equal(money('qcComm'), 560.8);

  quoteLeafFilter({ feet: 100, sold: 2800 });
  const under = money('qcComm');
  assert.equal(under, 46);
  window.saveOveragePct('leaffilter', '80');
  window.calcQuote();
  assert.equal(money('qcComm'), under);
  assert.doesNotMatch(document.getElementById('qcCommTier').textContent, /overage 80%/);
});

test('commission calculator pays 40% above par for Lighting and LeafFilter', () => {
  clearOverage();
  window.saveOveragePct('leaffilter', '50');
  window.saveOveragePct('roofline', '10');
  window.setQcProduct('leaffilter');
  document.getElementById('esSaleAmt').value = '4000';
  window.esSetProduct('roofline');
  window.openCommCalc('edit');
  document.getElementById('cc_0').value = '100';
  window.calcComm();
  // Retail $3,900, sold $4,000. 8% of par $2,535 is $202.80, plus 40% of $965 = $588.80.
  assert.equal(money('ccTotal'), 588.8);
  assert.match(document.getElementById('ccOverCommLabel').textContent, /40%/);

  window.openCommCalc('log');
  document.getElementById('cc_0').value = '100';
  document.getElementById('ccSoldAt').value = '4000';
  window.calcComm();
  assert.equal(money('ccTotal'), 588.8);
  assert.match(document.getElementById('ccOverCommLabel').textContent, /40%/);
});

test('settings sync falls back when overage columns are missing and does not rewrite leads', async () => {
  clearOverage();
  window.saveOveragePct('leaffilter', '33');
  window.saveOveragePct('roofline', '44');
  const upserts = [];
  const tables = [];
  window.sb = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null })
    },
    from(table) {
      tables.push(table);
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: null, error: null }),
        upsert(payload) {
          upserts.push(JSON.parse(JSON.stringify(payload)));
          const missing = ['overage_pct_leaffilter', 'overage_pct_roofline'].find(col => Object.prototype.hasOwnProperty.call(payload, col));
          if (missing) {
            return Promise.resolve({ error: { message: "Could not find the '" + missing + "' column of 'app_settings' in the schema cache" } });
          }
          return Promise.resolve({ data: null, error: null });
        }
      };
    }
  };
  await window.syncSettingsToSupabase();
  assert.equal(upserts.length, 3);
  assert.equal(upserts[0].overage_pct_leaffilter, 33);
  assert.equal(upserts[0].overage_pct_roofline, 44);
  assert.equal(Object.prototype.hasOwnProperty.call(upserts[2], 'overage_pct_leaffilter'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(upserts[2], 'overage_pct_roofline'), false);
  assert.equal(upserts[2].user_id, 'user-1');
  assert.equal(tables.includes('leads'), false);
  assert.equal(window.overagePctFor('leaffilter'), 33);
  assert.equal(window.overagePctFor('roofline'), 44);
});

test('loading settings keeps a saved product overage, including 0', async () => {
  clearOverage();
  function sbWith(row) {
    const upserts = [];
    return {
      upserts,
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null })
      },
      from() {
        return {
          select() { return this; },
          eq() { return this; },
          maybeSingle: async () => ({ data: row, error: null }),
          upsert(payload) {
            upserts.push(JSON.parse(JSON.stringify(payload)));
            return Promise.resolve({ data: null, error: null });
          }
        };
      }
    };
  }

  // Steve's live row: product percents win over the old opening % of 0.
  let sb = sbWith({
    opening_price_pct: 0,
    admin_default: true,
    admin_in_opening: true,
    overage_pct_leaffilter: 20,
    overage_pct_roofline: 10
  });
  window.sb = sb;
  await window.loadSettingsFromSupabase();
  assert.equal(window.overagePctFor('leaffilter'), 20);
  assert.equal(window.overagePctFor('roofline'), 10);
  assert.equal(document.getElementById('overageLf').value, '20');
  assert.equal(document.getElementById('overageLtg').value, '10');
  assert.equal(sb.upserts.length, 0);
  assert.equal(window.localStorage.getItem('cc_admin_default'), 'true');
  assert.equal(window.localStorage.getItem('cc_admin_in_opening'), 'true');

  // A customized product percent is not replaced by the old opening %.
  window.localStorage.setItem('cc_overage_pct_leaffilter', '20');
  window.localStorage.setItem('cc_overage_pct_roofline', '40');
  sb = sbWith({ opening_price_pct: 10, overage_pct_leaffilter: 20, overage_pct_roofline: 40 });
  window.sb = sb;
  await window.loadSettingsFromSupabase();
  assert.equal(window.overagePctFor('leaffilter'), 20);
  assert.equal(window.overagePctFor('roofline'), 10);
  assert.equal(sb.upserts.length, 1);
  assert.equal(sb.upserts[0].overage_pct_leaffilter, 20);
  assert.equal(sb.upserts[0].overage_pct_roofline, 10);
  assert.equal(sb.upserts[0].opening_price_pct, null);

  // The old single opening % is kept when both products are still the 40% default.
  clearOverage();
  window.localStorage.removeItem('cc_opening_retired');
  sb = sbWith({ opening_price_pct: 10 });
  window.sb = sb;
  await window.loadSettingsFromSupabase();
  assert.equal(window.overagePctFor('leaffilter'), 10);
  assert.equal(window.overagePctFor('roofline'), 10);
  assert.equal(sb.upserts[0].opening_price_pct, null);

  // 0 in the old box does not wipe the 40% default.
  clearOverage();
  window.localStorage.removeItem('cc_opening_retired');
  sb = sbWith({ opening_price_pct: 0 });
  window.sb = sb;
  await window.loadSettingsFromSupabase();
  assert.equal(window.overagePctFor('leaffilter'), 40);
  assert.equal(window.overagePctFor('roofline'), 40);
  assert.equal(sb.upserts.length, 0);

  window.sb = sbWith({ overage_pct_leaffilter: 0, overage_pct_roofline: 18 });
  await window.loadSettingsFromSupabase();
  assert.equal(window.overagePctFor('leaffilter'), 0);
  assert.equal(window.overagePctFor('roofline'), 18);
  assert.equal(document.getElementById('overageLf').value, '0');
  assert.equal(document.getElementById('overageLtg').value, '18');
});

test('settings no longer has the yellow quote calculator box', () => {
  assert.equal(document.getElementById('openingPricePct'), null);
  assert.equal(document.getElementById('adminDefaultChk'), null);
  assert.equal(document.getElementById('adminInOpeningChk'), null);
  assert.equal(html.includes('Quote Calculator Settings'), false);
  assert.equal(html.includes('Opening Price % Over Retail'), false);
  const calc = document.getElementById('calcConfigSection');
  assert.match(calc.textContent, /Edit Prices/);
  assert.doesNotMatch(calc.textContent, /Opening Price/);
  assert.equal(document.getElementById('overageLf') != null, true);
  assert.equal(document.getElementById('overageLtg') != null, true);
});

test('quote opening price uses the product overage and shows that percent', () => {
  clearOverage();
  window.sb = null;
  window.localStorage.setItem('cc_admin_default', 'true');
  window.localStorage.setItem('cc_admin_in_opening', 'true');
  window.localStorage.setItem('cc_opening_pct', '0');
  window.initQuoteTab();
  window.saveOveragePct('leaffilter', '20');
  window.saveOveragePct('roofline', '10');

  quoteLeafFilter({ feet: 100, sold: 4000 });
  // (Retail $3,900 + $500 admin) × 1.20 = $5,280. The old opening % of 0 is ignored.
  assert.equal(money('qcOpening'), 5280);
  assert.match(document.getElementById('qcOpeningLabel').textContent, /\+20%/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /LeafFilter overage 20%/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /\$500 admin/);
  assert.match(document.getElementById('qcOverageHint').textContent, /LeafFilter opening price includes 20%/);
  assert.match(document.getElementById('qcOverageHint').textContent, /\$500 admin/);
  // Opening markup is 20%. Commission stays 8% of par $2,535 ($202.80) plus 40% of $965 = $588.80.
  assert.equal(money('qcComm'), 588.8);
  assert.match(document.getElementById('qcCommTier').textContent, /overage 40%/);

  window.setQcProduct('roofline');
  document.getElementById('qc_0').value = '100';
  document.getElementById('qcSoldAt').value = '6000';
  document.getElementById('qcFinPlan').value = '';
  window.calcQuote();
  // (Retail $5,200 + $500 admin) × 1.10 = $6,270.
  assert.equal(money('qcOpening'), 6270);
  assert.match(document.getElementById('qcOpeningLabel').textContent, /\+10%/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /Lighting overage 10%/);
  // Same 40% above-par rate: 8% of par $3,380 ($270.40) plus 40% of $2,120 = $1,118.40.
  assert.equal(money('qcComm'), 1118.4);
  assert.match(document.getElementById('qcCommTier').textContent, /overage 40%/);

  window.toggleQcOverage();
  // Markup off: opening is retail + $500 admin, with no overage multiplier.
  assert.equal(money('qcOpening'), 5700);
  assert.equal(document.getElementById('qcOpeningLabel').textContent, 'OPENING PRICE');
  assert.match(document.getElementById('qcOpeningPct').textContent, /not included/);
  assert.match(document.getElementById('qcOpeningPct').textContent, /\$500 admin/);
  assert.match(document.getElementById('qcOverageHint').textContent, /not included/);
  window.toggleQcOverage();
});

test('opening price is (retail + $500 admin) times one plus the product overage', () => {
  clearOverage();
  window.localStorage.setItem('cc_admin_in_opening', 'false');
  window.localStorage.setItem('cc_admin_default', 'true');
  if (document.getElementById('qcOverageChk').textContent.trim() !== '✓') window.toggleQcOverage();
  window.setQcProduct('leaffilter');
  window.renderQCItems();
  document.getElementById('qc_1').value = '100';
  document.getElementById('qcSoldAt').value = '';
  document.getElementById('qcFinPlan').value = '';

  window.saveOveragePct('leaffilter', '30');
  assert.equal(money('qcOpening'), 5850);
  assert.equal(document.getElementById('qcOpening').textContent, '$5,850.00');
  assert.equal(money('qcParAdmin'), 3100);
  assert.equal(document.getElementById('qcParAdmin').textContent, '$3,100.00');
  assert.match(document.getElementById('qcOpeningPct').textContent, /LeafFilter overage 30% · retail \$4,000\.00 \+ \$500 admin/);

  window.saveOveragePct('leaffilter', '47');
  assert.equal(money('qcOpening'), 6615);
  assert.equal(document.getElementById('qcOpening').textContent, '$6,615.00');
  assert.equal(money('qcParAdmin'), 3100);
  assert.match(document.getElementById('qcOpeningPct').textContent, /LeafFilter overage 47% · retail \$4,000\.00 \+ \$500 admin/);

  window.saveOveragePct('roofline', '30');
  window.setQcProduct('roofline');
  document.getElementById('qc_0').value = '0';
  document.getElementById('qc_1').value = '5';
  document.getElementById('qcSoldAt').value = '';
  window.calcQuote();
  assert.equal(money('qcOpening'), 5850);
  assert.equal(money('qcParAdmin'), 3100);
  assert.match(document.getElementById('qcOpeningPct').textContent, /Lighting overage 30% · retail \$4,000\.00 \+ \$500 admin/);

  window.saveOveragePct('roofline', '47');
  assert.equal(money('qcOpening'), 6615);
  assert.equal(document.getElementById('qcOpening').textContent, '$6,615.00');
  assert.equal(money('qcParAdmin'), 3100);
  assert.match(document.getElementById('qcOpeningPct').textContent, /Lighting overage 47% · retail \$4,000\.00 \+ \$500 admin/);
  assert.match(html, /\(retail \+ ADMIN_FEE\) \* \(1 \+ openingPct \/ 100\)/);
});

test('saved admin flags still apply with the settings checkboxes gone', () => {
  window.sb = null;
  clearOverage();
  window.saveOveragePct('leaffilter', '0');
  window.localStorage.setItem('cc_admin_default', 'false');
  window.localStorage.setItem('cc_admin_in_opening', 'true');
  window.initQuoteTab();
  quoteLeafFilter({ feet: 100, sold: 0 });
  // Opening price always includes the $500 admin fee, including at 0% overage: $3,900 + $500.
  assert.equal(money('qcOpening'), 4400);
  assert.match(document.getElementById('qcOpeningPct').textContent, /\$500 admin/);
  // Saved "admin in PAR minimum" stays off. Opening still includes admin, so this
  // short quote sits above a PAR minimum that is only 65% of retail.
  quoteLeafFilter({ feet: 10, sold: 0 });
  assert.equal(document.getElementById('qcMinParBox').textContent, '✅ Opening is $636.50 above PAR min of $253.50');
  assert.doesNotMatch(document.getElementById('qcMinParBox').textContent, /\$500 admin/);

  window.localStorage.removeItem('cc_admin_default');
  window.localStorage.setItem('cc_admin_in_opening', 'false');
  window.initQuoteTab();
  quoteLeafFilter({ feet: 100, sold: 0 });
  // The retired admin-in-opening flag no longer drops the fee. PAR + admin is unchanged.
  assert.equal(money('qcOpening'), 4400);
  assert.equal(money('qcParAdmin'), 3035);
  // Finance lifts the PAR minimum above this opening, and that minimum still includes $500 admin.
  quoteLeafFilter({ feet: 10, sold: 0, fin: '4115|18.75' });
  assert.match(document.getElementById('qcMinParBox').textContent, /Min to hit PAR: \$927\.38 \(incl\. \$500 admin\)/);
});
