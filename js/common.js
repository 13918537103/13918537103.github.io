/* Xiaoduo Quant Academy — shared utilities */

// Creem checkout URL. Currently TEST mode — replace with the LIVE URL
// (no /test/ in path) after the account passes review and product is promoted.
const CREEM_CHECKOUT_URL = 'https://www.creem.io/test/payment/prod_5yKOuGpbozKMs1ih9jk35o';
const SUPPORT_EMAIL = 'chenqi@xiaoduoquant.cn';

function renderTabBar(active) {
    const items = [
        { key: 'home', href: 'index.html', icon: '🏠', label: 'Home' },
        { key: 'curriculum', href: 'index.html#curriculum', icon: '📚', label: 'Curriculum' },
        { key: 'pricing', href: 'index.html#pricing', icon: '💳', label: 'Pricing' },
        { key: 'about', href: 'about.html', icon: '💡', label: 'About' },
    ];
    const nav = document.querySelector('.tab-bar');
    if (!nav) return;
    nav.innerHTML = items.map(it =>
        `<a href="${it.href}" class="tab-item ${it.key === active ? 'active' : ''}">
            <span class="tab-icon">${it.icon}</span>${it.label}
        </a>`).join('');
}

function initEnrollButtons() {
    const subject = encodeURIComponent('Course Enrollment: Quantitative Investing Foundations ($129)');
    const body = encodeURIComponent('Hi, I would like to enroll in the Quantitative Investing Foundations course (10 lessons, $129).\nPlease send me checkout and access details.\n\nMy name:\nBackground (coding / finance):');
    document.querySelectorAll('.enroll-btn').forEach(a => {
        a.href = CREEM_CHECKOUT_URL || `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
    });
}