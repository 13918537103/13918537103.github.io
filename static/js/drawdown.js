/* 小哆说量化 — 回撤tab模块（策略详情页内嵌，apiBase 按策略传入） */

const DDTab = (() => {
    let ddChart = null;
    let drawdownData = null;
    let statsData = null;
    let apiBase = '';
    let inited = false;
    let currentRange = '3m';

    async function init(base) {
        apiBase = base;
        try {
            const [dd, stats] = await Promise.all([
                fetchAPI(`${apiBase}/drawdown`),
                fetchAPI(`${apiBase}/stats`),
            ]);
            drawdownData = dd;
            statsData = stats;
            inited = true;
            renderPage(currentRange, dd, stats);
        } catch (e) {
            document.getElementById('statusCard').innerHTML =
                '<div class="loading">数据加载失败</div>';
            console.error(e);
        }
    }

    function setRange(range) {
        currentRange = range;
        document.querySelectorAll('#pane-drawdown .time-btn').forEach(b =>
            b.classList.toggle('active', b.dataset.range === range));
        renderPage(range, drawdownData, statsData);
    }

    function resize() { if (ddChart) ddChart.resize(); }
    window.addEventListener('resize', resize);

    function filterByRange(data, range) {
        if (!data || !data.length) return [];
        const now = new Date(data[data.length - 1].date);
        let months = 3;
        if (range === '6m') months = 6;
        else if (range === '1y') months = 12;
        else if (range === '2y') months = 24;
        else if (range === '3y') months = 36;
        const cutoff = new Date(now);
        cutoff.setMonth(cutoff.getMonth() - months);
        const cutoffStr = cutoff.toISOString().slice(0, 10);
        return data.filter(d => d.date >= cutoffStr);
    }

    function renderPage(range, dd, stats) {
        if (!dd) return;
        const filteredSeries = filterByRange(dd.series, range);
        const filteredDates = new Set(filteredSeries.map(p => p.date));

        const filteredBenchmarks = {};
        if (dd.benchmarks) {
            for (const [code, benchData] of Object.entries(dd.benchmarks)) {
                filteredBenchmarks[code] = benchData.filter(p => filteredDates.has(p.date));
            }
        }
        const filteredEpisodes = dd.episodes.filter(ep => filteredDates.has(ep.recovery_date));

        // 状态卡始终反映真实当前回撤（高点可能在窗口外），时间范围只影响图表与区间统计
        const filteredDD = {
            series: filteredSeries,
            episodes: filteredEpisodes,
            current: dd.current,
            benchmarks: filteredBenchmarks,
        };

        renderStatusCard(filteredDD, stats);
        renderChart(filteredDD);
        if (stats) renderSummary(filteredDD, stats);
        renderEpisodes(filteredEpisodes);
    }

    function renderStatusCard(dd, stats) {
        const card = document.getElementById('statusCard');
        const cur = dd.current;

        if (!cur) {
            card.innerHTML = `
                <div class="drawdown-status" style="display:flex;justify-content:space-between;align-items:center">
                    <div>
                        <div class="dd-status-label">当前状态</div>
                        <div class="dd-status-value status-recovered">✓ 创新高 / 已修复</div>
                    </div>
                    <div style="text-align:right">
                        <div class="dd-status-label">最新净值</div>
                        <div style="font-size:20px;font-weight:700;color:var(--gold)">
                            ${formatNumber(1 + stats.total_return, 4)}
                        </div>
                    </div>
                </div>
            `;
            return;
        }

        const ddPct = (cur.current_dd * 100).toFixed(2);
        const recPct = Math.round(cur.recovery_progress * 100);
        const recColor = recPct > 60 ? 'var(--green)' : recPct > 30 ? 'var(--gold)' : 'var(--red)';

        card.innerHTML = `
            <div class="drawdown-status" style="display:flex;flex-direction:column;gap:12px">
                <div style="display:flex;justify-content:space-between;align-items:center">
                    <div>
                        <div class="dd-status-label">当前状态</div>
                        <div class="dd-status-value status-recovering">⚠ 回撤修复中</div>
                    </div>
                    <div style="text-align:right">
                        <div class="dd-status-label">当前回撤</div>
                        <div style="font-size:24px;font-weight:700;color:var(--red)">${ddPct}%</div>
                    </div>
                </div>
                <div style="font-size:12px;color:var(--text-secondary)">
                    高点 ${cur.peak_date} &nbsp;·&nbsp; 最低 ${cur.trough_date}
                </div>
                <div>
                    <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                        <span style="font-size:12px;color:var(--text-secondary)">修复进度</span>
                        <span style="font-size:12px;font-weight:600;color:${recColor}">${recPct}%</span>
                    </div>
                    <div style="background:var(--bg-primary);border-radius:4px;height:8px;overflow:hidden">
                        <div style="width:${recPct}%;height:100%;background:${recColor};border-radius:4px;transition:width 0.3s"></div>
                    </div>
                    <div style="text-align:right;font-size:11px;color:var(--text-muted);margin-top:4px">
                        已持续 ${cur.days_in_drawdown} 天
                    </div>
                </div>
            </div>
        `;
    }

    function renderChart(dd) {
        const series = dd.series;
        if (!series.length) return;
        const T = chartTheme();

        const dates = series.map(p => p.date);
        const ddValues = series.map(p => +(Math.abs(p.dd) * 100).toFixed(3));

        const allValues = [...ddValues];
        if (dd.benchmarks) {
            for (const [, benchData] of Object.entries(dd.benchmarks)) {
                for (const p of benchData) {
                    if (p.dd !== null && p.dd !== undefined) {
                        allValues.push(+(p.dd * 100).toFixed(3));
                    }
                }
            }
        }
        const maxAbsDd = Math.max(...allValues, 0.5);
        const yAxisMax = Math.ceil(maxAbsDd * 1.1 * 2) / 2;

        const markAreas = dd.episodes.map(ep => [
            { xAxis: ep.peak_date, itemStyle: { color: 'rgba(239,83,80,0.08)' } },
            { xAxis: ep.recovery_date },
        ]);
        if (dd.current) {
            // 高点在窗口外时，标记区间从窗口首日开始
            const peakX = dd.current.peak_date < dates[0] ? dates[0] : dd.current.peak_date;
            markAreas.push([
                { xAxis: peakX, itemStyle: { color: 'rgba(239,83,80,0.15)' } },
                { xAxis: series[series.length - 1].date },
            ]);
        }

        const benchmarkColors = ['#4FC3F7', '#AB47BC'];
        const benchmarkSeries = [];
        if (dd.benchmarks) {
            let ci = 0;
            for (const [code, benchData] of Object.entries(dd.benchmarks)) {
                const benchDateMap = new Map(benchData.map(p => [p.date, p.dd]));
                const alignedValues = dates.map(d => {
                    const dd = benchDateMap.get(d);
                    return dd !== undefined ? +(dd * 100).toFixed(3) : null;
                });
                const name = code === 'hs300' ? '沪深300回撤' : code === 'zz500' ? '中证500回撤' : code;
                benchmarkSeries.push({
                    name: name, type: 'line', data: alignedValues,
                    smooth: true, showSymbol: false, sampling: 'lttb',
                    lineStyle: { width: 1.5, color: benchmarkColors[ci], type: 'dashed' },
                    itemStyle: { color: benchmarkColors[ci] },
                });
                ci++;
            }
        }

        const option = {
            backgroundColor: 'transparent',
            legend: {
                data: ['策略回撤', ...benchmarkSeries.map(s => s.name)],
                top: 4, right: 8,
                textStyle: { color: T.legend, fontSize: 10 },
                itemWidth: 14, itemHeight: 2, itemGap: 8,
            },
            tooltip: {
                trigger: 'axis',
                backgroundColor: T.tipBg,
                borderColor: T.tipBorder,
                textStyle: { color: T.tipText, fontSize: 12 },
                formatter: function(params) {
                    let html = `<div style="font-size:11px;color:#8A8A9A;margin-bottom:4px">${params[0].axisValue}</div>`;
                    for (const p of params) {
                        if (p.value === null || p.value === undefined) continue;
                        const ddStr = p.value === 0 ? '0.00%' : '-' + p.value.toFixed(2) + '%';
                        html += `<div style="display:flex;align-items:center;gap:6px;margin:2px 0">
                            <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color}"></span>
                            <span style="flex:1">${p.seriesName}</span>
                            <span style="font-weight:600">${ddStr}</span>
                        </div>`;
                    }
                    const stratParam = params.find(p => p.seriesName === '策略回撤');
                    if (stratParam) {
                        const pt = series[stratParam.dataIndex];
                        let recStr = '--';
                        if (pt && pt.recovery !== null && pt.recovery !== undefined) {
                            recStr = Math.round(pt.recovery * 100) + '%';
                        }
                        html += `<div style="display:flex;justify-content:space-between;gap:16px;margin-top:4px;padding-top:4px;border-top:1px solid #2A2A3E">
                            <span style="color:#8A8A9A;font-size:11px">修复进度</span>
                            <span style="font-weight:600;font-size:11px">${recStr}</span>
                        </div>`;
                    }
                    return html;
                },
            },
            grid: { left: 45, right: 12, top: 32, bottom: 28 },
            xAxis: {
                type: 'category', data: dates, boundaryGap: false,
                axisLine: { lineStyle: { color: T.axis } },
                axisLabel: { color: T.label, fontSize: 10, formatter: v => v.slice(2, 7) },
                axisTick: { show: false },
            },
            yAxis: {
                type: 'value', min: 0, max: yAxisMax,
                axisLine: { show: false },
                splitLine: { lineStyle: { color: T.split } },
                axisLabel: { color: T.label, fontSize: 10, formatter: v => v.toFixed(0) + '%' },
                inverse: true,
            },
            series: [{
                name: '策略回撤', type: 'line', data: ddValues,
                smooth: true, showSymbol: false, sampling: 'lttb',
                lineStyle: { width: 1.5, color: '#EF5350' },
                areaStyle: {
                    color: {
                        type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                        colorStops: [
                            { offset: 0, color: 'rgba(239,83,80,0.05)' },
                            { offset: 1, color: 'rgba(239,83,80,0.45)' },
                        ],
                    },
                },
                markArea: { silent: true, data: markAreas },
                z: 10,
            }, ...benchmarkSeries],
        };

        if (!ddChart) ddChart = echarts.init(document.getElementById('ddChart'));
        ddChart.setOption(option, true);
    }

    function renderSummary(dd, stats) {
        const episodes = dd.episodes;
        const series = dd.series;
        // 区间最大回撤 = 窗口内到达过的最深回撤点（含未修复episode在窗口内的部分）
        let maxDd = series.length ? Math.max(...series.map(p => Math.abs(p.dd))) : 0;
        let avgDd = 0;
        if (episodes.length) {
            maxDd = Math.max(maxDd, ...episodes.map(e => e.max_dd));
            avgDd = episodes.reduce((sum, e) => sum + e.max_dd, 0) / episodes.length;
        }

        document.getElementById('maxDd').textContent = formatPercent(-maxDd);
        document.getElementById('avgDd').textContent = formatPercent(-avgDd);
        document.getElementById('epCount').textContent = episodes.length;
    }

    function renderEpisodes(episodes) {
        const el = document.getElementById('episodesList');
        if (!episodes.length) {
            el.innerHTML = '<div class="loading">暂无已修复回撤记录</div>';
            return;
        }
        const sorted = [...episodes].sort((a, b) => b.recovery_date.localeCompare(a.recovery_date));
        el.innerHTML = sorted.map(ep => {
            const ddPct = (ep.max_dd * 100).toFixed(2);
            return `
                <div class="history-item">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                        <div class="history-date">回撤 -${ddPct}%</div>
                        <div style="font-size:12px;color:var(--text-secondary)">修复 ${ep.days} 天</div>
                    </div>
                    <div class="history-holdings">
                        高点 ${ep.peak_date} → 最低 ${ep.trough_date} → 修复 ${ep.recovery_date}
                    </div>
                </div>
            `;
        }).join('');
    }

    function refresh() { renderPage(currentRange, drawdownData, statsData); }

    return { init, setRange, resize, refresh, get inited() { return inited; } };
})();