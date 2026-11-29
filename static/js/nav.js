/* 小哆说量化 — 净值tab模块（策略详情页内嵌，apiBase 按策略传入） */

const NavTab = (() => {
    let chart = null;
    let fullNavData = [];
    let benchmarkData = {};
    let apiBase = '';
    let inited = false;
    let range = 'all';

    async function init(base) {
        apiBase = base;
        try {
            const [navCurve, benchmarks, stats] = await Promise.all([
                fetchAPI(`${apiBase}/nav-curve`),
                fetchAPI('/api/benchmarks'),
                fetchAPI(`${apiBase}/stats`),
            ]);
            fullNavData = navCurve;
            benchmarkData = benchmarks;
            inited = true;
            renderChart(range);
            initCalendar();
            const sd = document.getElementById('startDate');
            if (sd) {
                sd.textContent = stats.start_date?.slice(2) || '--';
                document.getElementById('latestNav').textContent = formatNumber(1 + stats.total_return, 2);
                document.getElementById('tradeDays').textContent = stats.n_days;
            }
        } catch (e) {
            document.getElementById('chartWrapper').innerHTML =
                '<div class="loading">数据加载失败</div>';
        }
    }

    function renderChart(r) {
        const filtered = filterCurveByRange(fullNavData, r);
        if (!filtered.length) return;
        const dates = filtered.map(d => d.date);
        const series = [{
            name: '策略净值', color: '#C5A55A', width: 2.5, area: true,
            data: filtered.map(d => d.nav),
        }];
        let ci = 0;
        const benchColors = ['#4FC3F7', '#AB47BC'];
        for (const [, info] of Object.entries(benchmarkData)) {
            series.push({
                name: info.name, color: benchColors[ci % 2], width: 1.5,
                data: alignToDates(info.data, dates),
            });
            ci++;
        }
        if (!chart) chart = echarts.init(document.getElementById('chartWrapper'));
        chart.setOption(navChartOption(dates, series), true);
    }

    function setRange(r) {
        range = r;
        document.querySelectorAll('#pane-nav .time-btn').forEach(b =>
            b.classList.toggle('active', b.dataset.range === r));
        renderChart(r);
    }

    function resize() { if (chart) chart.resize(); }

    window.addEventListener('resize', resize);

    /* ── 收益率日历 ─────────────────────────────────────────── */
    let calView = 'month';
    let calYear = null;
    let calMonth = null;
    let dailyReturns = {};
    let monthlyReturns = {};
    let yearReturns = {};
    let dataYears = [];

    function buildReturnMaps() {
        dailyReturns = {};
        monthlyReturns = {};
        yearReturns = {};
        if (!fullNavData.length) return;
        const navByDate = new Map(fullNavData.map(d => [d.date, d.nav]));
        const dates = fullNavData.map(d => d.date).sort();
        for (let i = 1; i < dates.length; i++) {
            const prev = navByDate.get(dates[i - 1]);
            const cur = navByDate.get(dates[i]);
            if (prev && cur) dailyReturns[dates[i]] = cur / prev - 1;
        }
        const monthLast = {};
        for (const d of fullNavData) {
            const ym = d.date.slice(0, 7);
            if (!monthLast[ym] || d.date > monthLast[ym]) monthLast[ym] = d.date;
        }
        const monthLastNav = {};
        for (const ym of Object.keys(monthLast)) monthLastNav[ym] = navByDate.get(monthLast[ym]);
        const yms = Object.keys(monthLastNav).sort();
        for (let i = 1; i < yms.length; i++) {
            const prev = monthLastNav[yms[i - 1]];
            const cur = monthLastNav[yms[i]];
            if (prev && cur) monthlyReturns[yms[i]] = cur / prev - 1;
        }
        const yearLast = {};
        const yearFirst = {};
        for (const d of fullNavData) {
            const y = d.date.slice(0, 4);
            if (!yearFirst[y]) yearFirst[y] = d.nav;
            yearLast[y] = d.nav;
        }
        for (const y of Object.keys(yearLast)) {
            if (yearFirst[y]) yearReturns[y] = yearLast[y] / yearFirst[y] - 1;
        }
        dataYears = Object.keys(yearLast).sort();
    }

    function initCalendar() {
        buildReturnMaps();
        if (!dataYears.length) return;
        const lastDate = fullNavData[fullNavData.length - 1].date;
        calYear = parseInt(lastDate.slice(0, 4));
        calMonth = parseInt(lastDate.slice(5, 7));
        renderCalendar();
    }

    function setCalView(v) {
        calView = v;
        document.querySelectorAll('.cal-toggle-btn').forEach(b =>
            b.classList.toggle('active', b.dataset.view === v));
        renderCalendar();
    }

    function calPrev() {
        if (calView === 'month') {
            calMonth--;
            if (calMonth < 1) { calMonth = 12; calYear--; }
        } else {
            calYear--;
        }
        renderCalendar();
    }

    function calNext() {
        if (calView === 'month') {
            calMonth++;
            if (calMonth > 12) { calMonth = 1; calYear++; }
        } else {
            calYear++;
        }
        renderCalendar();
    }

    function retColor(r) {
        if (r === null || r === undefined) return 'rgba(42, 42, 62, 0.4)';
        const intensity = Math.min(Math.abs(r) / 0.04, 1);
        const alpha = 0.18 + intensity * 0.55;
        // A股: 红涨绿跌
        return r >= 0
            ? `rgba(239, 83, 80, ${alpha})`
            : `rgba(76, 175, 80, ${alpha})`;
    }

    function renderCalendar() {
        const label = document.getElementById('calLabel');
        const body = document.getElementById('calBody');
        const summary = document.getElementById('calSummary');
        if (!label) return;
        if (calView === 'month') {
            label.textContent = `${calYear}年${calMonth}月`;
            body.innerHTML = renderMonthView();
            summary.innerHTML = renderMonthSummary();
        } else {
            label.textContent = `${calYear}年`;
            body.innerHTML = renderYearView();
            summary.innerHTML = renderYearSummary();
        }
    }

    function renderMonthView() {
        const firstDay = new Date(calYear, calMonth - 1, 1);
        const daysInMonth = new Date(calYear, calMonth, 0).getDate();
        const startDow = (firstDay.getDay() + 6) % 7;
        let html = '<div class="cal-grid cal-month">';
        ['一', '二', '三', '四', '五', '六', '日'].forEach(d => {
            html += `<div class="cal-head">${d}</div>`;
        });
        for (let i = 0; i < startDow; i++) html += '<div class="cal-cell cal-empty"></div>';
        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const r = dailyReturns[dateStr];
            const bg = retColor(r);
            const hasData = r !== null && r !== undefined;
            const txt = hasData ? (r * 100).toFixed(2) + '%' : '';
            const cls = hasData ? (r >= 0 ? 'positive' : 'negative') : '';
            html += `<div class="cal-cell cal-day ${cls}" style="background:${bg}">
                <div class="cal-date">${d}</div>
                <div class="cal-ret">${txt}</div>
            </div>`;
        }
        html += '</div>';
        return html;
    }

    function renderMonthSummary() {
        const ym = `${calYear}-${String(calMonth).padStart(2, '0')}`;
        const mr = monthlyReturns[ym];
        let tradeDays = 0, upDays = 0;
        const prefix = `${calYear}-${String(calMonth).padStart(2, '0')}-`;
        for (const dateStr of Object.keys(dailyReturns)) {
            if (!dateStr.startsWith(prefix)) continue;
            tradeDays++;
            if (dailyReturns[dateStr] >= 0) upDays++;
        }
        const winRate = tradeDays ? (upDays / tradeDays * 100).toFixed(0) : 0;
        const mrTxt = mr === null || mr === undefined ? '--' : (mr * 100).toFixed(2) + '%';
        const mrCls = mr === null || mr === undefined ? '' : (mr >= 0 ? 'positive' : 'negative');
        return `<div class="cal-summary-row">
            <span>月收益 <b class="${mrCls}">${mrTxt}</b></span>
            <span>交易日 <b>${tradeDays}</b>天</span>
            <span>胜率 <b>${winRate}%</b></span>
        </div>`;
    }

    function renderYearView() {
        let html = '<div class="cal-grid cal-year">';
        for (let m = 1; m <= 12; m++) {
            const key = `${calYear}-${String(m).padStart(2, '0')}`;
            const r = monthlyReturns[key];
            const bg = retColor(r);
            const hasData = r !== null && r !== undefined;
            const txt = hasData ? (r * 100).toFixed(2) + '%' : '--';
            const cls = hasData ? (r >= 0 ? 'positive' : 'negative') : 'empty';
            html += `<div class="cal-cell cal-month-cell ${cls}" style="background:${bg}">
                <div class="cal-month-name">${m}月</div>
                <div class="cal-month-ret">${txt}</div>
            </div>`;
        }
        html += '</div>';
        return html;
    }

    function renderYearSummary() {
        const yr = yearReturns[calYear];
        let upMonths = 0, totalMonths = 0;
        for (let m = 1; m <= 12; m++) {
            const key = `${calYear}-${String(m).padStart(2, '0')}`;
            const r = monthlyReturns[key];
            if (r === null || r === undefined) continue;
            totalMonths++;
            if (r >= 0) upMonths++;
        }
        const yrTxt = yr === null || yr === undefined ? '--' : (yr * 100).toFixed(2) + '%';
        const yrCls = yr === null || yr === undefined ? '' : (yr >= 0 ? 'positive' : 'negative');
        return `<div class="cal-summary-row">
            <span>年收益 <b class="${yrCls}">${yrTxt}</b></span>
            <span>正收益月 <b>${upMonths}/${totalMonths}</b></span>
        </div>`;
    }

    function refresh() { renderChart(range); }

    return { init, setRange, resize, refresh, setCalView, calPrev, calNext, get inited() { return inited; } };
})();