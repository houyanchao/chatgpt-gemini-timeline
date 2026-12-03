/**
 * Changelog Modal - 版本更新弹窗
 * 
 * 负责渲染更新内容弹窗，关闭时标记已读。
 * 由 PromptButtonManager 的 Logo 按钮触发调用。
 * 
 * 使用 chrome.storage.local 存储已读版本，跨所有 AI 站点共享状态。
 */

class ChangelogModal {
    constructor() {
        this.STORAGE_KEY = 'ait-changelog-read-version';
        this.overlay = null;
        this._dismissalController = null;
        this._boundHandleEscape = this._handleEscape.bind(this);
    }

    /**
     * 无条件弹出更新弹窗（供外部调用，如 Logo 按钮点击）
     */
    async show() {
        await TimelineI18n.ready();

        if (!this._hasContent()) return;
        this._render();
    }

    _hasContent() {
        const { id, featuredPlugin, features, improvements } = CHANGELOG_DATA;
        return Boolean(id && (featuredPlugin === 'dsh-tab-bar' || features?.length || improvements?.length));
    }

    /**
     * 检查是否有未读更新
     * @returns {Promise<boolean>}
     */
    async hasUpdate() {
        try {
            if (!this._hasContent()) return false;

            const readId = await this._getReadVersion();
            return readId !== CHANGELOG_DATA.id;
        } catch {
            return false;
        }
    }

    /**
     * 获取已读版本号
     */
    _getReadVersion() {
        return new Promise(resolve => {
            try {
                chrome.storage.local.get(this.STORAGE_KEY, result => {
                    resolve(result?.[this.STORAGE_KEY] || null);
                });
            } catch {
                resolve(null);
            }
        });
    }

    /**
     * 标记当前版本为已读
     */
    _markAsRead() {
        try {
            chrome.storage.local.set({
                [this.STORAGE_KEY]: CHANGELOG_DATA.id
            });
        } catch (e) {
            // warn('[ChangelogModal] markAsRead error:', e);
        }
    }

    /**
     * 获取当前语言环境（zh 或 en）
     */
    _getLang() {
        try {
            const uiLang = TimelineI18n.getUILanguage() || navigator.language || 'en';
            return uiLang.startsWith('zh') ? 'zh' : 'en';
        } catch {
            return 'en';
        }
    }

    /**
     * 渲染一个分组区域（标题 + 列表）
     */
    _renderSection(container, titleText, emoji, items, lang) {
        if (!items?.length) return;

        const section = document.createElement('div');
        section.className = 'changelog-section';

        const header = document.createElement('div');
        header.className = 'changelog-section-header';
        header.innerHTML = `<span class="changelog-section-emoji">${emoji}</span><span class="changelog-section-title">${titleText}</span>`;

        const list = document.createElement('ul');
        list.className = 'changelog-modal-list';

        for (const item of items) {
            const li = document.createElement('li');
            li.className = 'changelog-modal-item';

            const dot = document.createElement('span');
            dot.className = 'changelog-item-dot';

            const text = document.createElement('span');
            text.className = 'changelog-item-text';
            text.textContent = item[lang] || item.en || item.zh || '';

            li.appendChild(dot);
            li.appendChild(text);
            list.appendChild(li);
        }

        section.appendChild(header);
        section.appendChild(list);
        container.appendChild(section);
    }

    _renderTabBarIntro(body, lang) {
        const zh = lang === 'zh';
        const packageName = 'dsh-tab-bar';
        body.classList.add('changelog-tab-feature');
        body.innerHTML = `
            <p class="changelog-tab-recommendation">${zh
                ? 'DeepSeek Harness 用户必装的神级插件'
                : 'A must-have plugin for DeepSeek Harness users'}</p>
            <div class="changelog-tab-heading">
                <img src="${chrome.runtime.getURL('assets/dsh-tab-bar.png')}" width="52" height="52" alt="">
                <div>
                    <h2>${zh ? '会话标签栏' : 'Conversation tabs'}</h2>
                    <p><code>${packageName}</code></p>
                </div>
            </div>
            <p class="changelog-tab-intro">${zh
                ? '像用浏览器一样管理对话。每个对话一个标签页，点一下就能切换。'
                : 'Manage chats like browser tabs. Each conversation has its own tab, just one click away.'}</p>
            <p class="changelog-tab-author-note">${zh
                ? '大家好，我是本插件的作者 hyc。最近我给 DeepSeek Harness 做了这款会话标签栏插件，用户反馈超级好。如果你用着顺手，欢迎到 GitHub 给项目点个 Star。谢谢支持！'
                : 'Hi, I’m hyc, the creator of this extension. I recently built this conversation tab plugin for DeepSeek Harness, and users have given it great feedback. If you find it useful, I’d appreciate a star on GitHub. Thanks for your support!'}</p>
            <div class="changelog-tab-actions">
                <button type="button" class="changelog-tab-action">${zh ? '复制插件名' : 'Copy plugin name'}</button>
                <a class="changelog-tab-action" href="https://github.com/houyanchao/${packageName}" target="_blank" rel="noopener noreferrer">
                    ${zh ? '查看 GitHub 开源' : 'View source on GitHub'} <span aria-hidden="true">↗</span>
                </a>
            </div>`;

        const copyButton = body.querySelector('.changelog-tab-actions button');
        copyButton.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(packageName);
                if (copyButton.isConnected) window.globalToastManager?.success(zh ? '已复制插件名' : 'Plugin name copied', copyButton);
            } catch {
                if (copyButton.isConnected) window.globalToastManager?.error(
                    zh ? '复制失败，请选中上方插件名手动复制。' : 'Select the plugin name above to copy it manually.', copyButton);
            }
        });
    }

    /**
     * 渲染弹窗
     */
    _render() {
        if (this.overlay) return;

        const lang = this._getLang();
        const version = chrome.runtime.getManifest?.()?.version || '';

        const overlay = document.createElement('div');
        const dismissalController = new AbortController();
        const { signal } = dismissalController;
        overlay.className = 'changelog-modal-overlay';
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) this._close();
        });

        const modal = document.createElement('div');
        modal.className = 'changelog-modal';

        // Header
        const header = document.createElement('div');
        header.className = 'changelog-modal-header';

        const headerIcon = document.createElement('div');
        headerIcon.className = 'changelog-modal-icon';
        const logoImg = document.createElement('img');
        logoImg.src = chrome.runtime.getURL('icons/icon128.png');
        logoImg.className = 'changelog-modal-logo';
        headerIcon.appendChild(logoImg);

        const headerContent = document.createElement('div');
        headerContent.className = 'changelog-modal-header-content';

        const title = document.createElement('div');
        title.className = 'changelog-modal-title';
        const titleText = TimelineI18n.getMessage('changelogTitle') || 'Timeline 更新啦！';
        title.innerHTML = `${titleText} <span class="changelog-version-badge">v${version}</span>`;

        const subtitle = document.createElement('div');
        subtitle.className = 'changelog-modal-subtitle';
        const userCount = '40,000+';
        subtitle.textContent = TimelineI18n.getMessage('changelogSubtitle', [userCount]) || `${userCount} 用户在用，新版本体验再升级。`;

        headerContent.appendChild(title);
        headerContent.appendChild(subtitle);

        header.appendChild(headerIcon);
        header.appendChild(headerContent);

        // Body - grouped sections
        const body = document.createElement('div');
        body.className = 'changelog-modal-body';

        if (CHANGELOG_DATA.featuredPlugin === 'dsh-tab-bar') {
            this._renderTabBarIntro(body, lang);
        } else {
            const featTitle = TimelineI18n.getMessage('changelogFeatures') || '新功能';
            const improveTitle = TimelineI18n.getMessage('changelogImprovements') || '功能优化';
            this._renderSection(body, featTitle, '✨', CHANGELOG_DATA.features, lang);
            this._renderSection(body, improveTitle, '🔧', CHANGELOG_DATA.improvements, lang);
        }

        // Rating prompt
        const ratingBar = document.createElement('div');
        ratingBar.className = 'changelog-rating-bar';
        ratingBar.hidden = CHANGELOG_DATA.showRatingPrompt === false;

        const isEdge = /Edg/i.test(navigator.userAgent);
        const storeName = isEdge ? 'Edge' : 'Chrome';

        const ratingText = document.createElement('span');
        ratingText.className = 'changelog-rating-text';
        ratingText.textContent = lang === 'zh'
            ? `如果 Timeline 帮到了你，求在 ${storeName} 插件商店给个 5 星好评，能帮助更多人发现它！`
            : `If Timeline helped you, a 5-star review on the ${storeName} Web Store helps more people discover it!`;
        const storeUrl = isEdge
            ? 'https://microsoftedge.microsoft.com/addons/detail/ai-timeline%EF%BC%9Agemini%E3%80%81chatgp/ekednjjojnhlajfobalaaihkibbdcbab'
            : 'https://chromewebstore.google.com/detail/timeline-chatgpt-gemini-c/fgebdnlceacaiaeikopldglhffljjlhh/reviews?utm_source=item-share-cb';

        const ratingBtn = document.createElement('a');
        ratingBtn.className = 'changelog-rating-btn';
        ratingBtn.href = storeUrl;
        ratingBtn.target = '_blank';
        ratingBtn.textContent = lang === 'zh' ? '⭐ 前往评分' : '⭐ Rate it';

        ratingBar.appendChild(ratingText);
        ratingBar.appendChild(ratingBtn);

        // Footer
        const footer = document.createElement('div');
        footer.className = 'changelog-modal-footer';

        const footerLinks = document.createElement('div');
        footerLinks.className = 'changelog-footer-links';

        const docsLink = document.createElement('a');
        docsLink.href = 'https://timeline4ai.com/#/guide?section=timeline';
        docsLink.target = '_blank';
        docsLink.className = 'changelog-footer-icon';
        docsLink.title = TimelineI18n.getMessage('aboutBtnDocs') || '功能文档';
        docsLink.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/></svg>';

        const githubLink = document.createElement('a');
        githubLink.href = 'https://github.com/houyanchao/chatgpt-gemini-timeline';
        githubLink.target = '_blank';
        githubLink.className = 'changelog-footer-icon';
        githubLink.title = TimelineI18n.getMessage('aboutBtnGithub') || 'GitHub 开源';
        githubLink.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 00-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0020 4.77 5.07 5.07 0 0019.91 1S18.73.65 16 2.48a13.38 13.38 0 00-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 005 4.77a5.44 5.44 0 00-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 009 18.13V22"/></svg>';

        const dshTabId = 'dsh-promo';
        const dshTooltipText = lang === 'zh' ? 'DeepSeek Harness 插件' : 'DeepSeek Harness Plugin';
        const dshButton = document.createElement('button');
        dshButton.type = 'button';
        dshButton.className = 'changelog-footer-icon changelog-footer-dsh';
        dshButton.setAttribute('aria-label', dshTooltipText);

        const dshIcon = document.createElement('span');
        dshIcon.className = 'changelog-footer-dsh-mark';
        dshIcon.setAttribute('aria-hidden', 'true');
        const dshIconUrl = chrome.runtime.getURL('images/logo/deepseek-harness.svg');
        dshIcon.style.setProperty('--changelog-dsh-icon', `url("${dshIconUrl}")`);
        dshButton.appendChild(dshIcon);

        const tooltipOpts = { style: 'mini', placement: 'top' };
        const docsTooltipText = TimelineI18n.getMessage('aboutBtnDocs') || '功能文档';
        const githubTooltipText = TimelineI18n.getMessage('aboutBtnGithub') || 'GitHub 开源';

        docsLink.addEventListener('mouseenter', () => {
            window.globalTooltipManager?.show('changelog-docs', 'button', docsLink, docsTooltipText, tooltipOpts);
        });
        docsLink.addEventListener('mouseleave', () => {
            window.globalTooltipManager?.hide();
        });
        githubLink.addEventListener('mouseenter', () => {
            window.globalTooltipManager?.show('changelog-github', 'button', githubLink, githubTooltipText, tooltipOpts);
        });
        githubLink.addEventListener('mouseleave', () => {
            window.globalTooltipManager?.hide();
        });

        const showDshTooltip = () => {
            window.globalTooltipManager?.show('changelog-dsh-plugin', 'button', dshButton, dshTooltipText, tooltipOpts);
        };
        const hideDshTooltip = () => window.globalTooltipManager?.hide();
        dshButton.addEventListener('mouseenter', showDshTooltip);
        dshButton.addEventListener('focus', showDshTooltip);
        dshButton.addEventListener('mouseleave', hideDshTooltip);
        dshButton.addEventListener('blur', hideDshTooltip);

        let openingDshTab = false;
        dshButton.addEventListener('click', async () => {
            if (openingDshTab || signal.aborted) return;
            openingDshTab = true;
            window.globalTooltipManager?.hide(true);

            try {
                await window.panelModal?.show(dshTabId, { signal });
                const panel = window.panelModal;
                if (!signal.aborted && panel?.isVisible && panel.currentTabId === dshTabId) {
                    this._close();
                    panel.tabsContainer?.querySelector(`[data-tab-id="${dshTabId}"]`)?.focus();
                }
            } finally {
                openingDshTab = false;
            }
        });

        footerLinks.appendChild(docsLink);
        footerLinks.appendChild(githubLink);
        footerLinks.appendChild(dshButton);

        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'changelog-modal-btn';
        confirmBtn.textContent = lang === 'zh' ? '我知道了' : 'Got it';
        confirmBtn.addEventListener('click', () => this._close());

        footer.appendChild(footerLinks);
        footer.appendChild(confirmBtn);

        modal.appendChild(header);
        modal.appendChild(body);
        modal.appendChild(ratingBar);
        modal.appendChild(footer);
        overlay.appendChild(modal);

        document.body.appendChild(overlay);

        requestAnimationFrame(() => {
            if (!signal.aborted) overlay.classList.add('visible');
        });

        this.overlay = overlay;
        this._dismissalController = dismissalController;
        document.addEventListener('keydown', this._boundHandleEscape);
    }

    /**
     * 关闭弹窗并标记已读
     */
    _close() {
        const overlay = this.overlay;
        if (!overlay || this._dismissalController.signal.aborted) return;

        this._dismissalController.abort();
        overlay.classList.remove('visible');
        document.removeEventListener('keydown', this._boundHandleEscape);
        window.globalTooltipManager?.hide(true);

        setTimeout(() => {
            overlay.remove();
            this.overlay = null;
            this._dismissalController = null;
        }, 200);

        this._markAsRead();
    }

    _handleEscape(e) {
        if (e.key === 'Escape') {
            this._close();
        }
    }
}

// ==================== 全局单例 ====================

if (!window.changelogModal) {
    window.changelogModal = new ChangelogModal();
    
    // popup 模式：自动弹窗（延迟 3 秒，避免干扰页面加载）
    if (CHANGELOG_DATA.displayMode === 'popup') {
        window.AITPlatformFeatures.register('changelog-popup', async () => {
            const hasUpdate = await window.changelogModal.hasUpdate();
            if (hasUpdate) window.changelogModal.show();
        }, { delay: 3000 });
    }
}
