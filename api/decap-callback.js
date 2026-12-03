'use strict';

// Decap CMS 自托管 GitHub OAuth —— 第二步（回调页）
// GitHub 授权后跳回 /api/decap-callback?code=...&state=...
// 用 code 换取 access_token，再通过 postMessage 交给 Decap CMS。

const crypto = require('crypto');

const CLIENT_ID = process.env.GITHUB_OAUTH_CLIENT_ID || '';
const CLIENT_SECRET = process.env.GITHUB_OAUTH_CLIENT_SECRET || '';
const CALLBACK_URL = process.env.DECAP_CALLBACK_URL || 'https://www.suo.ma/api/decap-callback';
const PROVIDER = 'github';

function sign(nonce) {
    return crypto.createHmac('sha256', CLIENT_SECRET).update(nonce).digest('hex').slice(0, 24);
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

function resultPage(kind, payload) {
    var message = 'authorization:' + PROVIDER + ':' + kind + ':' + JSON.stringify(payload);
    var tip = kind === 'success'
        ? '授权成功，正在返回内容管理器…'
        : '授权失败：' + escapeHtml(payload.message || '未知错误');
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>GitHub 授权</title><style>' +
        'body{font-family:"Microsoft YaHei",sans-serif;background:#f0f0f0;color:#222;margin:0;padding:40px 20px;text-align:center}' +
        '.box{max-width:440px;margin:0 auto;background:#fff;border:1px solid #c8c8c8;padding:24px;box-shadow:0 4px 16px rgba(0,0,0,.12)}' +
        'p{line-height:1.7;font-size:14px;word-break:break-all}' +
        '</style></head><body><div class="box"><p>' + tip + '</p><script>' +
        'window.opener&&window.opener.postMessage(' + JSON.stringify(message) + ',window.location.origin);' +
        '</script></div></body></html>';
}

module.exports = async (req, res) => {
    const query = req.query || {};

    res.status(200);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    function finish(kind, payload) {
        return res.end(resultPage(kind, payload));
    }

    if (query.error) {
        return finish('error', { message: 'GitHub 授权被拒绝：' + (query.error_description || query.error) });
    }

    var code = query.code;
    var rawState = query.state || '';
    if (!code) {
        return finish('error', { message: '缺少授权码 code，请从后台重新登录。' });
    }

    var parts = String(rawState).split('.');
    if (parts.length !== 2 || !parts[0]) {
        return finish('error', { message: 'state 参数无效，请重新登录。' });
    }
    var expected = sign(parts[0]);
    var a = Buffer.from(expected, 'utf8');
    var b = Buffer.from(parts[1], 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return finish('error', { message: 'state 校验失败，请重新登录。' });
    }

    try {
        var body = new URLSearchParams({
            client_id: CLIENT_ID,
            client_secret: CLIENT_SECRET,
            code: String(code),
            redirect_uri: CALLBACK_URL
        }).toString();

        var tokenRes = await fetch('https://github.com/login/oauth/access_token', {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: body
        });
        var data = await tokenRes.json();

        if (data.error || !data.access_token) {
            return finish('error', {
                message: '换取 token 失败：' + (data.error_description || data.error || '未返回 access_token')
            });
        }

        return finish('success', { token: data.access_token, provider: PROVIDER });
    } catch (err) {
        return finish('error', {
            message: '服务器错误：' + (err && err.message ? err.message : '未知错误')
        });
    }
};
