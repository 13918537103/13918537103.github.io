/* 小哆说量化 — 策略详情页控制器（一套模板 × 3策略） */

const S = getParam('s', 'etf_rotation');
let TAB = getParam('tab', 'today');
const API = `/api/${S}`;

let META = null;
let todayLoaded = false;
let historyLoaded = false;

/* ── 页面骨架 ───────────────────────────────────────────────── */

async function boot() {
    renderTabBar('strategy');
    try {
        const manifest = await fetchManifest();
        META = manifest.strategies.find(x => x.id === S) || manifest.strategies[0];
    } catch (e) {
        document.getElementById('todayExtra').innerHTML =
            '<div class="loading">策略数据加载失败</div>';
        return;
    }
    document.title = `${META.name} · 小哆说量化`;
    document.getElementById('pageTitle').textContent = META.name;
    document.getElementById('pageSubtitle').textContent = META.tagline + ' · 课程教学参考案例';

    // 策略切换器
    const manifest = await fetchManifest();
    document.getElementById('strategySwitcher').innerHTML = manifest.strategies.map(x =>
        `<a class="switch-pill ${x.id === S ? 'active' : ''}"
            href="/static/strategy.html?s=${x.id}&tab=${TAB}"
            style="--pill-color:${STRATEGY_COLORS[x.id]}">${x.short_name}</a>`).join('');

    // 内部tab（移动端）；PC宽屏四pane同屏，全部初始化
    document.querySelectorAll('#innerTabs .inner-tab').forEach(btn => {
        btn.addEventListener('click', () => showTab(btn.dataset.tab));
    });
    const mq = window.matchMedia('(min-width: 900px)');
    if (mq.matches) {
        initAllPanes();
    } else {
        showTab(['today', 'nav', 'drawdown', 'history'].includes(TAB) ? TAB : 'today');
    }
    mq.addEventListener('change', e => {
        if (e.matches) initAllPanes();
        else showTab(TAB);
        // 断点切换后按新主题重绘图表
        if (NavTab.inited) NavTab.refresh();
        if (DDTab.inited) DDTab.refresh();
    });
}

function initAllPanes() {
    if (!todayLoaded) loadToday();
    if (!NavTab.inited) NavTab.init(API);
    if (!DDTab.inited) DDTab.init(API);
    if (!historyLoaded) loadHistory();
}

function showTab(key) {
    TAB = key;
    document.querySelectorAll('#innerTabs .inner-tab').forEach(b =>
        b.classList.toggle('active', b.dataset.tab === key));
    document.querySelectorAll('.tab-pane').forEach(p =>
        p.classList.toggle('active', p.id === `pane-${key}`));
    history.replaceState(null, '', `?s=${S}&tab=${key}`);

    if (key === 'today' && !todayLoaded) loadToday();
    if (key === 'nav') {
        if (!NavTab.inited) NavTab.init(API); else NavTab.resize();
    }
    if (key === 'drawdown') {
        if (!DDTab.inited) DDTab.init(API); else DDTab.resize();
    }
    if (key === 'history' && !historyLoaded) loadHistory();
}

/* ── 今日tab ────────────────────────────────────────────────── */

async function loadToday() {
    todayLoaded = true;
    const st = META.stats;
    document.getElementById('todayStats').innerHTML = `
        <div class="stat-card"><div class="stat-label">年化收益</div>
            <div class="stat-value ${returnClass(st.ann_return)}">${formatPercent(st.ann_return)}</div></div>
        <div class="stat-card"><div class="stat-label">夏普比率</div>
            <div class="stat-value">${formatNumber(st.sharpe, 2)}</div></div>
        <div class="stat-card"><div class="stat-label">历史最大回撤</div>
            <div class="stat-value negative">${formatPercent(-st.max_drawdown)}</div></div>
        <div class="stat-card"><div class="stat-label">当前回撤</div>
            <div class="stat-value ${st.current_drawdown > 0 ? 'negative' : 'positive'}">${formatPercent(-st.current_drawdown)}</div></div>
    `;

    let today;
    try {
        today = await fetchAPI(`${API}/today`);
    } catch (e) {
        document.getElementById('holdingsList').innerHTML =
            '<div class="loading">今日信号加载失败</div>';
        return;
    }

    // 三策略统一口径：信号日期=执行日（风格轮动取 exec_date），因子日期=因子数据日
    const unit = META.asset_type === '股票' ? '只股票' : '只ETF';
    const signalDate = S === 'style_rotation' ? (today.exec_date || today.date) : today.date;
    const third = S === 'style_rotation'
        ? `仓位 ${formatPercent(today.position_pct, 1)}`
        : (today.n_screened ? `筛选 ${today.n_screened}${unit}` : '');
    document.getElementById('signalMeta').innerHTML = `
        <span>信号日期: ${signalDate || '--'}</span>
        <span>${today.factor_date ? '因子日期: ' + today.factor_date : ''}</span>
        <span>${third}</span>`;

    if (S === 'etf_rotation') renderRotationToday(today);
    else if (S === 'gtht_multifactor') renderGthtToday(today);
    else if (S === 'style_rotation') renderStyleToday(today);
}

function holdingCard(h, sub) {
    const priceText = h.buy_price ? `参考价 ¥${h.buy_price.toFixed(3)}` : '';
    const subText = sub || [h.stock, priceText].filter(Boolean).join(' · ');
    return `
        <div class="holding-card">
            <div class="holding-info">
                <div class="holding-name">${h.name}</div>
                <div class="holding-code">${subText}</div>
            </div>
            <div class="holding-weight">${formatPercent(h.weight, 1)}<span> 权重</span></div>
        </div>`;
}

function renderHoldings(holdings, subFn) {
    document.getElementById('holdingsList').innerHTML =
        holdings.map(h => holdingCard(h, subFn ? subFn(h) : null)).join('') ||
        '<div class="loading">今日无持仓</div>';
}

/* ETF轮动：防守提示 + 合并持仓 */
function renderRotationToday(today) {
    document.getElementById('todayExtra').innerHTML = today.defensive ? `
        <div class="notice-banner notice-defense">
            🛡 防御状态：全部持仓为货币基金，等待市场信号恢复
        </div>` : '';
    renderHoldings(today.holdings);
}

/* 国泰海通多因子：因子说明 + 执行时间轴 */
async function renderGthtToday(today) {
    let fm = {};
    try { fm = await fetchAPI(`${API}/factor-meta`); } catch (e) { /* 可选 */ }

    const prevHTML = (today.prev_holdings || []).map(h => {
        const retTxt = h.return !== null && h.return !== undefined
            ? `<span class="${returnClass(h.return)}">${signPrefix(h.return)}${formatPercent(h.return)}</span>` : '';
        return `<div class="timeline-item">
            <span>${h.name}</span>${retTxt}
        </div>`;
    }).join('') || '<div class="timeline-item muted">上一期无持仓</div>';

    document.getElementById('todayExtra').innerHTML = `
        ${today.pending ? `<div class="notice-banner notice-pending">⏳ 本期信号待执行：${today.date} ${today.buy_time} 买入</div>` : ''}
        <div class="factor-card">
            <div class="factor-name">${fm.factor_label || '国泰海通 动量评分'}</div>
            <div class="factor-desc">${fm.algorithm || ''}</div>
        </div>
        <div class="timeline-card">
            <div class="timeline-step">
                <div class="timeline-time">${today.sell_time || '09:31'}</div>
                <div class="timeline-body">
                    <div class="timeline-title">卖出上期持仓</div>
                    ${prevHTML}
                </div>
            </div>
            <div class="timeline-step">
                <div class="timeline-time">${today.buy_time || '09:31'}</div>
                <div class="timeline-body">
                    <div class="timeline-title">买入本期 top${today.holdings.length}</div>
                    <div class="timeline-hint">隔夜持有，次日同一时间卖出</div>
                </div>
            </div>
        </div>`;
    renderHoldings(today.holdings, h =>
        [h.stock, h.factor_value !== null && h.factor_value !== undefined ? `评分 ${h.factor_value.toFixed(2)}` : '',
         h.buy_price ? `参考价 ¥${h.buy_price.toFixed(3)}` : ''].filter(Boolean).join(' · '));
}

/* 风格轮动：持仓明细 + 调仓动作 */
async function renderStyleToday(today) {
    document.getElementById('todayExtra').innerHTML = today.is_cash ? `
        <div class="notice-banner notice-defense">⚪ 空仓保护：风格组动量评分走弱，等待信号恢复</div>` : '';

    renderHoldings(today.holdings, h =>
        [h.stock, h.entry_date ? `${h.entry_date} 建仓` : '',
         `当日 ${signPrefix(h.daily_return)}${formatPercent(h.daily_return)}`].filter(Boolean).join(' · '));

    // 调仓动作
    const actions = today.actions || [];
    document.getElementById('actionsBlock').innerHTML = actions.length ? `
        <div class="section-title">今日调仓动作</div>
        ${actions.map(a => `
            <div class="action-item">
                <span class="action-side ${a.side === 'buy' ? 'action-buy' : 'action-sell'}">
                    ${a.side === 'buy' ? '买' : '卖'}
                </span>
                <div class="action-body">
                    <div class="action-name">${a.name} <span class="action-pp">${a.pp != null ? a.pp.toFixed(1) + '%' : ''}</span></div>
                    <div class="action-reason">${a.reason || a.trigger || ''}</div>
                </div>
            </div>`).join('')}` : '';
}

/* ── 历史tab ────────────────────────────────────────────────── */

async function loadHistory() {
    historyLoaded = true;
    try {
        const history = await fetchAPI(`${API}/history?days=30`);
        const valid = history.filter(h => h.return !== null);
        const wins = valid.filter(h => h.return > 0).length;
        const avg = valid.length ? valid.reduce((s, h) => s + h.return, 0) / valid.length : 0;
        document.getElementById('histWinRate').textContent =
            valid.length ? formatPercent(wins / valid.length) : '--';
        document.getElementById('histAvgReturn').textContent =
            valid.length ? signPrefix(avg) + formatPercent(avg) : '--';
        document.getElementById('histCount').textContent = history.length;

        document.getElementById('historyList').innerHTML = history.map(h => {
            const retText = h.return !== null ? `${signPrefix(h.return)}${formatPercent(h.return)}` : '--';
            return `
                <div class="history-item">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                        <span class="history-date">${h.date}</span>
                        <span class="history-return ${returnClass(h.return)}">${retText}</span>
                    </div>
                    <div class="history-holdings">${h.holdings.join('、')}</div>
                </div>`;
        }).join('');
    } catch (e) {
        document.getElementById('historyList').innerHTML =
            '<div class="loading">历史数据加载失败</div>';
    }
}

boot();