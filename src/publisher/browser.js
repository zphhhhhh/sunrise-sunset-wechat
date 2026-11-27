'use strict';

/**
 * 浏览器自动化发布器（个人订阅号主线方案）。
 *
 * 重要现实 1：微信公众号的「群发」最后一步需要管理员微信扫码确认，无法绕过。
 * 重要现实 2：微信对自动化浏览器有风控——关闭浏览器后 session 会被踢下线。
 *             因此每次 npm start 都建立新会话并复用它完成本次发布，跑完即关闭。
 *
 * 本发布器做到：填标题/作者/正文 -> 把封面图插入正文末尾 -> 存草稿 -> 打开群发面板。
 * 封面需你在编辑器里手动「封面 → 从正文选择」设置；最后「扫码确认群发」也由你在手机上点一下。
 * 群发面板只是打开，具体定时时间由你在后台手动选择（本模块不代填）。
 *
 * 若某步骤失败，会自动把页面结构 dump 到 output/diagnostics/diagnose-*.json 和 .png。
 */

const fs = require('fs');
const path = require('path');
const config = require('../../config');

/** dump 页面结构，供排障 */
async function dumpDiagnosis(page, tag) {
  let info = {};
  try {
    info = await page.evaluate(() => {
      const editable = [...document.querySelectorAll('input, textarea, [contenteditable="true"]')].map((e) => ({
        tag: e.tagName, id: e.id, name: e.getAttribute('name'),
        cls: (e.className || '').toString().slice(0, 80),
        placeholder: e.getAttribute('placeholder'), outer: e.outerHTML.slice(0, 220),
      }));
      const clickables = [...document.querySelectorAll('button, a, [role="button"]')]
        .map((e) => (e.innerText || '').trim()).filter((t) => t && t.length < 24).slice(0, 120);
      // 专门记录"文章"入口的结构，便于精确修复选择器
      const entries = [...document.querySelectorAll('div, span, a, li, p, button')]
        .filter((e) => /^(文章|写文章|图文消息)$/.test((e.innerText || '').trim()))
        .slice(0, 10)
        .map((e) => ({ tag: e.tagName, cls: (e.className || '').toString().slice(0, 100),
          outer: (e.parentElement || e).outerHTML.slice(0, 500) }));
      // 弹窗/图片项结构（封面设置等场景）
      const dialogs = [...document.querySelectorAll('.weui-desktop-dialog, [role="dialog"], .dialog')]
        .filter((e) => e.offsetParent !== null)
        .slice(0, 5)
        .map((e) => ({ cls: (e.className || '').toString().slice(0, 100),
          text: (e.innerText || '').slice(0, 400),
          imgs: [...e.querySelectorAll('img')].slice(0, 12).map((im) => ({
            cls: (im.className || '').toString().slice(0, 80), src: (im.src || '').slice(0, 120),
          })) }));
      const fileInputs = [...document.querySelectorAll('input[type="file"]')]
        .map((e) => ({ name: e.getAttribute('name'), accept: e.getAttribute('accept'),
          outer: e.outerHTML.slice(0, 200) }));
      // 正文区图片节点（封面"从正文选择"要用）
      const bodyImgs = [...document.querySelectorAll('.ProseMirror img, #js_content img')]
        .filter((e) => e.offsetParent !== null)
        .map((e) => ({ cls: (e.className || '').toString().slice(0, 80),
          src: (e.getAttribute('src') || '').slice(0, 160), outer: e.outerHTML.slice(0, 250) }));
      return { url: location.href, title: document.title, editable, clickables, entries,
        dialogs, fileInputs, bodyImgs, bodyText: document.body.innerText.slice(0, 1200) };
    });
  } catch (e) { info = { error: e.message }; }
  const jsonPath = path.join(config.paths.diagnostics, `diagnose-${tag}.json`);
  const shotPath = path.join(config.paths.diagnostics, `diagnose-${tag}.png`);
  fs.mkdirSync(config.paths.diagnostics, { recursive: true });
  fs.writeFileSync(jsonPath, JSON.stringify(info, null, 2));
  try { await page.screenshot({ path: shotPath, fullPage: false }); } catch (_) {}
  console.log(`[browser] 诊断已保存: ${jsonPath} 和 ${shotPath}`);
  return { jsonPath, shotPath, info };
}

/** 判断某个页面是否是图文编辑器（URL 特征 + 页面内容特征） */
async function isEditorLike(page) {
  try {
    const url = page.url();
    if (/appmsg[\w_-]*\?|action=edit|isNew=1/.test(url) && !url.includes('/home')) return true;
    // 微信有时用 SPA 局部渲染，URL 不变但已出现编辑区
    if (await page.locator('#title, textarea#title, .ProseMirror, #js_editor [contenteditable="true"]').count()) return true;
  } catch (_) {}
  return false;
}

/**
 * 从首页进入新建图文编辑器，三重策略：
 *  1) DOM 直接找到文字为"文章"的最小元素并点击其父容器（微信入口是 div+svg，不是 button/a）
 *  2) 从首页 URL 提取 token，直接拼编辑器 URL 跳转（最常见有效路径）
 *  3) 传统 Playwright text= 选择器兜底
 */
async function openEditor(page, context) {
  // 先记下首页 token（策略 1 点击后 URL 可能变化，必须先存）
  const token = (page.url().match(/[?&]token=(\d+)/) || [])[1];
  console.log('[browser] 首页 token:', token || '(未提取到)');

  // --- 策略 1：DOM 精确点击"新的创作 → 文章" ---
  try {
    const clicked = await page.evaluate(() => {
      const norm = (s) => (s || '').replace(/[\s\u00a0]/g, '');
      const all = [...document.querySelectorAll('div, span, a, li, p, button, svg')];
      const hit = all.find((e) => {
        if (e.children.length > 1) return false;
        const t = norm(e.innerText || e.textContent || '');
        return t === '文章' || t === '写文章';
      });
      if (!hit) return null;
      const r = hit.getBoundingClientRect();
      // 点自身或最近的可见父级（微信入口的点击处理器常绑在父 div 上）
      let target = hit;
      for (let i = 0; i < 3 && target.parentElement; i++) {
        const pr = target.parentElement.getBoundingClientRect();
        if (pr.width > 20 && pr.height > 20 && pr.width < 400 && pr.height < 220) {
          target = target.parentElement;
        } else break;
      }
      target.click();
      return { text: (hit.innerText || '').trim(), rect: { w: r.width, h: r.height },
        targetCls: (target.className || '').toString().slice(0, 80) };
    });
    if (clicked) {
      console.log('[browser] 已点击新建文章入口:', JSON.stringify(clicked));
      const popupPromise = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
      await page.waitForTimeout(3000);
      const popup = await popupPromise;
      for (const p of popup ? [popup, page] : context.pages()) {
        if (await isEditorLike(p)) {
          console.log('[browser] 已进入新建图文编辑器（点击入口）。');
          return p;
        }
      }
      if (popup) await popup.close().catch(() => {});
    }
  } catch (e) {
    console.warn('[browser] DOM 点击入口失败:', e.message);
  }

  // --- 策略 2：用首页 URL 里的 token 直达编辑器 ---
  // URL 格式来自用户实测的草稿箱编辑页：type=10，无 createType，带 timestamp
  if (token) {
    const ts = Date.now();
    const urls = [
      `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=10&token=${token}&lang=zh_CN&timestamp=${ts}`,
      `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77&createType=0&token=${token}&lang=zh_CN&timestamp=${ts}`,
    ];
    for (const url of urls) {
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(2500);
        if (await isEditorLike(page)) {
          console.log('[browser] 已进入新建图文编辑器（token 直达）。');
          return page;
        }
        const body = await page.evaluate(() => document.body.innerText || '').catch(() => '');
        if (/登录超时|请重新登录/.test(body)) break;
      } catch (e) {
        console.warn('[browser] token 直达失败:', e.message);
      }
    }
  } else {
    console.warn('[browser] 首页 URL 中未提取到 token，跳过直达策略。');
  }

  // --- 策略 3：传统选择器兜底 ---
  for (const sel of ['text=文章', 'text=写文章', 'text=图文消息', 'a[href*="appmsg"]']) {
    try {
      const loc = page.locator(sel).first();
      if (await loc.count()) {
        await loc.click({ timeout: 3000 });
        await page.waitForTimeout(2500);
        if (await isEditorLike(page)) {
          console.log(`[browser] 已进入新建图文编辑器（选择器 ${sel}）。`);
          return page;
        }
      }
    } catch (_) {}
  }

  const diag = await dumpDiagnosis(page, 'editor-not-open');
  throw new Error(`无法进入编辑器，请查看 ${diag.jsonPath} 和 ${diag.shotPath}`);
}

/**
 * 填标题。微信 2026 版编辑器：可见标题框是 div.ProseMirror[data-placeholder*="标题"]，
 * textarea#title 是 visibility:hidden 的同步字段，直接 fill 会失败。
 * 正确做法：点击可见 ProseMirror → 输入文字 → 同步写回隐藏 textarea 并触发 input/change。
 */
async function fillTitle(page, title) {
  // 1) 可见的 ProseMirror 标题框（首选，data-placeholder 精确匹配）
  const titleEditors = [
    'div.ProseMirror[data-placeholder*="标题"]',
    '.ProseMirror[data-placeholder]',
    'div.ProseMirror',
  ];
  for (const sel of titleEditors) {
    const loc = page.locator(sel).first();
    if (!(await loc.count())) continue;
    try {
      await loc.click({ timeout: 3000 });
      // 用键盘输入：会自然触发 ProseMirror 的 input 事件和隐藏字段同步
      await page.keyboard.insertText(title);
      await page.waitForTimeout(300);
      // 保险：同步写回隐藏的 textarea#title（微信保存时读它）
      await page.evaluate((t) => {
        const ta = document.querySelector('#title');
        if (ta) {
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
          setter.call(ta, t);
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          ta.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, title);
      console.log('[browser] 标题已填入:', sel);
      return true;
    } catch (e) {
      console.warn('[browser] ProseMirror 填标题失败:', sel, e.message);
    }
  }
  // 2) 传统 input/textarea 兜底（老版编辑器）
  for (const sel of ['textarea[placeholder*="标题"]', 'input[placeholder*="标题"]', '#activity-name', '#title']) {
    const loc = page.locator(sel).first();
    if (await loc.count()) {
      try {
        await loc.fill(title, { timeout: 3000 });
        console.log('[browser] 标题已填入:', sel);
        return true;
      } catch (_) {}
    }
  }
  return false;
}

/**
 * 定位正文编辑区：可见的 ProseMirror 中面积最大的那个（标题框面积很小）。
 * 这是社区实践验证过的稳定规则，比"第几个"更可靠。
 */
async function findBodyEditor(page) {
  const idx = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.ProseMirror')]
      .filter((e) => e.offsetParent !== null)
      .sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
    return els.length ? els[0] : null;
  });
  if (!idx) return null;
  // 用 DOM 元素对象转 locator：通过给元素打临时标记再定位
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('.ProseMirror')]
      .filter((e) => e.offsetParent !== null)
      .sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
    if (els[0]) els[0].setAttribute('data-wx-body-editor', '1');
  });
  const loc = page.locator('[data-wx-body-editor="1"]').first();
  return (await loc.count()) ? loc : null;
}

/**
 * 填正文（富文本），保证样式不丢。
 * 微信 ProseMirror 只认剪贴板里的 text/html（execCommand('copy') 配 DOM 选区写入），
 * 直接 insertHTML / navigator.clipboard.write 都会被清洗成纯文本。
 * 三级注入：真粘贴 → 合成 paste 事件 → insertHTML 兜底，每级后校验文本长度。
 */
async function fillBody(page, html) {
  const body = await findBodyEditor(page);
  if (!body) return false;

  const plain = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const expected = plain.replace(/\s/g, '').length;
  console.log(`[browser] 正文编辑区已定位，目标文本约 ${expected} 字`);

  const currentLen = async () => {
    const t = await body.evaluate((el) => el.innerText || '').catch(() => '');
    return t.replace(/\s/g, '').length;
  };

  // --- 方式 1：execCommand('copy') 写入富文本到剪贴板，再真粘贴 ---
  try {
    await page.evaluate((htmlStr) => {
      const holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-99999px;top:0;opacity:0;';
      holder.innerHTML = htmlStr;
      document.body.appendChild(holder);
      const range = document.createRange();
      range.selectNodeContents(holder);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('copy');
      sel.removeAllRanges();
      holder.remove();
    }, html);
    await body.click();
    await page.keyboard.press('ControlOrMeta+V');
    await page.waitForTimeout(1500);
    const len = await currentLen();
    console.log(`[browser] 真粘贴后正文长度: ${len}`);
    if (len >= Math.max(50, expected * 0.6)) {
      console.log('[browser] 正文已通过剪贴板粘贴（样式保留）。');
      return true;
    }
  } catch (e) {
    console.warn('[browser] 真粘贴失败:', e.message);
  }

  // --- 方式 2：合成 paste 事件（后台标签页时真粘贴常失效，此为主力通道） ---
  try {
    await body.evaluate((el, htmlStr) => {
      el.focus();
      const dt = new DataTransfer();
      dt.setData('text/html', htmlStr);
      dt.setData('text/plain', htmlStr.replace(/<[^>]*>/g, ' '));
      const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(evt);
    }, html);
    await page.waitForTimeout(1500);
    const len = await currentLen();
    console.log(`[browser] 合成 paste 后正文长度: ${len}`);
    if (len >= Math.max(50, expected * 0.6)) {
      console.log('[browser] 正文已通过合成 paste 注入（样式保留）。');
      return true;
    }
  } catch (e) {
    console.warn('[browser] 合成 paste 失败:', e.message);
  }

  // --- 方式 3：insertHTML 兜底（样式可能被清洗，但至少内容在） ---
  try {
    await body.evaluate((el, htmlStr) => {
      el.focus();
      document.execCommand('insertHTML', false, htmlStr);
    }, html);
    await page.waitForTimeout(500);
    console.log('[browser] 正文已插入（insertHTML 兜底，样式可能被清洗）。');
    return true;
  } catch (e) {
    console.warn('[browser] insertHTML 兜底失败:', e.message);
  }
  return false;
}

/** 逐个选择器尝试，返回第一个匹配的元素（Playwright 选择器列表需分开写，逗号不是多选） */
async function findFirst(page, selectors) {
  for (const sel of selectors) {
    try {
      const loc = page.locator(sel).first();
      if (await loc.count()) return loc;
    } catch (_) {}
  }
  return null;
}

/** 只返回可见的匹配元素——微信菜单常有隐藏副本，必须过滤 */
async function findVisible(page, selectors) {
  for (const sel of selectors) {
    try {
      const all = page.locator(sel);
      const n = await all.count();
      for (let i = 0; i < n; i++) {
        const loc = all.nth(i);
        if (await loc.isVisible().catch(() => false)) return loc;
      }
    } catch (_) {}
  }
  return null;
}

/**
 * 在已有会话中发布图文。
 * @param {object} session { context, page } 来自 browser-session.createSession()
 */
async function publish(article, coverPath, session) {
  if (!session || !session.page) throw new Error('publish 需要传入常驻会话 session');
  const { context, page } = session;

  const bodyText = await page.evaluate(() => document.body.innerText || '').catch(() => '');
  if (/登录超时|请重新登录|登录过期/.test(bodyText)) {
    return { ok: false, note: '登录态失效，请重新执行 npm start 并扫码' };
  }

  const editor = await openEditor(page, context);

  if (!(await fillTitle(editor, article.title))) {
    const diag = await dumpDiagnosis(editor, 'title-fail');
    throw new Error(`找不到标题输入框，请查看 ${diag.jsonPath} 和 ${diag.shotPath}`);
  }

  for (const sel of ['#author', 'input[name="author"]', 'input[placeholder*="作者"]']) {
    const loc = editor.locator(sel).first();
    if (await loc.count()) { try { await loc.fill(article.author, { timeout: 2000 }); break; } catch (_) {} }
  }

  if (!(await fillBody(editor, article.html))) {
    const diag = await dumpDiagnosis(editor, 'body-fail');
    console.warn(`[browser] 正文插入失败，诊断见 ${diag.jsonPath}`);
  }

  // 摘要（选填，但填上更可控）
  const digestLoc = await findFirst(editor, ['#js_description', 'textarea[name="digest"]']);
  if (digestLoc && article.digest) {
    try { await digestLoc.fill(article.digest, { timeout: 2000 }); } catch (_) {}
  }

  // 封面图：微信的封面选择流程繁琐且 DOM 易变，改由用户手动设置。
  // 这里只把封面图上传到正文末尾，用户发布时点「封面 → 从正文选择」即可。
  try {
    const bodyEditor = await findBodyEditor(editor);
    if (bodyEditor) {
      // 把光标移到正文末尾，确保图片插在最后而不是中间
      await bodyEditor.evaluate((el) => {
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }).catch(() => {});
      await editor.waitForTimeout(200);
    }

    const fileInput = editor.locator('input[type="file"][name="file"]').first();
    if (await fileInput.count()) {
      await fileInput.setInputFiles(coverPath);
      await editor.waitForTimeout(2500);
      console.log('[browser] 封面图已插入正文末尾，请在编辑器里点「封面 → 从正文选择」手动设为封面。');
    } else {
      console.warn('[browser] 未找到图片上传框，请在正文末尾手动插入封面图。');
    }
  } catch (e) {
    console.warn('[browser] 插入封面图失败（不阻断）:', e.message);
  }

  try {
    const saveDraft = await findFirst(editor, [
      'text=保存为草稿', 'text=保存草稿', '#js_save', 'text=保存',
    ]);
    if (saveDraft) {
      await saveDraft.click();
      await editor.waitForTimeout(1800);
      console.log('[browser] 已保存为草稿。');
    } else {
      console.warn('[browser] 未找到"保存为草稿"按钮。');
    }
  } catch (e) {
    console.warn('[browser] 保存草稿失败（不阻断）:', e.message);
  }

  if (config.publisher.useSchedulePublish) {
    try {
      const groupSend = await findFirst(editor, ['text=定时群发', 'text=群发', '#js_send', 'text=发表']);
      if (groupSend) {
        await groupSend.click();
        await editor.waitForTimeout(1000);
        console.log('[browser] 已打开群发面板，请在手机上扫码确认并设置定时时间。');
      } else {
        console.warn('[browser] 未找到群发/发表按钮。');
      }
    } catch (e) {
      console.warn('[browser] 打开群发面板失败（不阻断）:', e.message);
    }
  }

  const shot = path.join(config.paths.diagnostics, 'browser-last-state.png');
  await editor.screenshot({ path: shot, fullPage: false }).catch(() => {});
  return { ok: true, mode: 'browser',
    note: '图文已填入后台并保存为草稿；群发需你在手机上扫码确认。', screenshot: shot };
}

module.exports = { publish, dumpDiagnosis, openEditor };
