'use strict';

// Decap CMS 自托管 GitHub OAuth —— 第一步（弹窗页）
// CMS 打开: /api/decap-auth?provider=github&site_id=...&scope=repo
// 本页按 NetlifyAuthenticator 协议与 CMS 握手，再跳转 GitHub 授权。

const crypto = require('crypto');

const CLIENT_ID = process.env.GITHUB_OAUTH_CLIENT_ID || '';
const CLIENT_SECRET = process.env.GITHUB_OAUTH_CLIENT_SECRET || '';
const CALLBACK_URL = process.env.DECAP_CALLBACK_URL || 'https://www.suo.ma/api/decap-callback';

function sign(nonce) {
    return crypto.createHmac('sha256', CLIENT_SECRET).update(nonce).digest('hex').slice(0, 24);
}

function sendHtml(res, body) {
    res.status(200);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.end(
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>GitHub 授权</title><style>' +
        'body{font-family:"Microsoft YaHei",sans-serif;background:#f0f0f0;color:#222;margin:0;padding:40px 20px;text-align:center}' +
        '.box{max-width:440px;margin:0 auto;background:#fff;border:1px solid #c8c8c8;padding:24px;box-shadow:0 4px 16px rgba(0,0,0,.12)}' +
        'p{line-height:1.7;font-size:14px;word-break:break-all}' +
        '</style></head><body><div class="box">' + body + '</div></body></html>'
    );
}

function failurePage(provider, message) {
    var errPrefix = 'authorization:' + provider + ':error:';
    var script = [
        '(function(){',
        'var OPENER=window.opener;var ORIGIN=window.location.origin;',
        'var ERR=' + JSON.stringify(errPrefix) + ';',
        'var MSG=' + JSON.stringify(JSON.stringify({ message: message })) + ';',
        'if(OPENER)OPENER.postMessage(ERR+MSG,ORIGIN);',
        '})();'
    ].join('');
    return '<p>登录失败：' + message + '</p><script>' + script + '</script>';
}

module.exports = async (req, res) => {
    const query = req.query || {};
    const provider = typeof query.provider === 'string' ? query.provider : 'github';
    const scope = typeof query.scope === 'string' && query.scope ? query.scope : 'repo';

    if (!CLIENT_ID || !CLIENT_SECRET) {
        return sendHtml(res, failurePage(
            provider,
            '后台尚未配置 GitHub OAuth 环境变量（GITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET）。'
        ));
    }

    const nonce = crypto.randomBytes(16).toString('hex');
    const state = nonce + '.' + sign(nonce);

    const auth = new URL('https://github.com/login/oauth/authorize');
    auth.searchParams.set('client_id', CLIENT_ID);
    auth.searchParams.set('redirect_uri', CALLBACK_URL);
    auth.searchParams.set('scope', scope);
    auth.searchParams.set('state', state);
    auth.searchParams.set('allow_signup', 'true');

    var helloPrefix = 'authorizing:' + provider;
    var errPrefix = 'authorization:' + provider + ':error:';

    var script = [
        '(function(){',
        'var OPENER=window.opener;var ORIGIN=window.location.origin;',
        'var HELLO=' + JSON.stringify(helloPrefix) + ';',
        'var ERR=' + JSON.stringify(errPrefix) + ';',
        'var AUTH=' + JSON.stringify(auth.toString()) + ';',
        'if(!OPENER){document.body.insertAdjacentHTML("afterbegin","<p>请从博客后台页面重新点击登录。</p>");return;}',
        'var timer=setTimeout(function(){OPENER.postMessage(ERR+JSON.stringify({message:"登录超时，请重试"}),ORIGIN);},60000);',
        'window.addEventListener("message",function(e){',
        'if(e.origin!==ORIGIN||e.data!==HELLO)return;',
        'clearTimeout(timer);window.location.assign(AUTH);',
        '});',
        'OPENER.postMessage(HELLO,ORIGIN);',
        '})();'
    ].join('');

    return sendHtml(res, '<p>正在连接 GitHub 授权，请稍候…</p><script>' + script + '</script>');
};
