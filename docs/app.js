(() => {
  'use strict';

  /* ========================================================================
     1. Authentic 8 Ambient Presets (mirrors src/styles/tokens.ts)
     ======================================================================== */
  const PRESETS = [
    {
      id: 'obsidian',
      name: 'Obsidian',
      zh: '深邃黑曜石',
      theme: 'dark',
      solid: '#0a0d14',
      gradient:
        'radial-gradient(ellipse 75% 58% at 18% 12%, rgba(30, 58, 95, 0.36), transparent 62%), radial-gradient(ellipse 68% 58% at 84% 20%, rgba(45, 37, 84, 0.30), transparent 64%), radial-gradient(ellipse 64% 52% at 50% 92%, rgba(22, 66, 74, 0.26), transparent 60%), #0a0d14',
      aurora: ['rgba(30, 58, 95, 0.44)', 'rgba(45, 37, 84, 0.36)', 'rgba(22, 66, 74, 0.34)'],
      swatch: 'linear-gradient(135deg, #0a0d14 0%, #1e3a5f 55%, #2d2554 100%)',
    },
    {
      id: 'graphite',
      name: 'Graphite',
      zh: '石墨灰',
      theme: 'dark',
      solid: '#14161a',
      gradient:
        'radial-gradient(ellipse 72% 58% at 20% 16%, rgba(56, 63, 76, 0.36), transparent 62%), radial-gradient(ellipse 66% 58% at 82% 24%, rgba(62, 64, 74, 0.28), transparent 64%), radial-gradient(ellipse 62% 50% at 48% 88%, rgba(42, 52, 58, 0.26), transparent 60%), #14161a',
      aurora: ['rgba(46, 52, 64, 0.45)', 'rgba(58, 61, 71, 0.36)', 'rgba(41, 53, 58, 0.34)'],
      swatch: 'linear-gradient(135deg, #14161a 0%, #2e3440 58%, #3f444f 100%)',
    },
    {
      id: 'midnight',
      name: 'Midnight',
      zh: '午夜蓝',
      theme: 'dark',
      solid: '#0a1222',
      gradient:
        'radial-gradient(ellipse 78% 60% at 16% 18%, rgba(24, 58, 112, 0.40), transparent 62%), radial-gradient(ellipse 70% 62% at 85% 26%, rgba(34, 48, 98, 0.32), transparent 64%), radial-gradient(ellipse 64% 52% at 52% 90%, rgba(18, 72, 92, 0.28), transparent 60%), #0a1222',
      aurora: ['rgba(24, 58, 112, 0.46)', 'rgba(34, 48, 98, 0.38)', 'rgba(18, 72, 92, 0.34)'],
      swatch: 'linear-gradient(135deg, #0a1222 0%, #183a70 55%, #223062 100%)',
    },
    {
      id: 'ocean',
      name: 'Ocean',
      zh: '深海青蓝',
      theme: 'dark',
      solid: '#081921',
      gradient:
        'radial-gradient(ellipse 76% 60% at 18% 15%, rgba(18, 78, 98, 0.40), transparent 62%), radial-gradient(ellipse 68% 58% at 82% 24%, rgba(26, 62, 94, 0.32), transparent 64%), radial-gradient(ellipse 66% 54% at 48% 90%, rgba(19, 86, 78, 0.30), transparent 60%), #081921',
      aurora: ['rgba(18, 78, 98, 0.46)', 'rgba(26, 62, 94, 0.38)', 'rgba(19, 86, 78, 0.36)'],
      swatch: 'linear-gradient(135deg, #081921 0%, #124e62 55%, #13564e 100%)',
    },
    {
      id: 'arctic',
      name: 'Arctic',
      zh: '冰川白',
      theme: 'light',
      solid: '#eff3f8',
      gradient:
        'radial-gradient(ellipse 76% 60% at 16% 14%, rgba(184, 212, 238, 0.52), transparent 62%), radial-gradient(ellipse 70% 60% at 84% 22%, rgba(205, 210, 238, 0.42), transparent 64%), radial-gradient(ellipse 64% 54% at 50% 90%, rgba(188, 226, 228, 0.38), transparent 60%), #eff3f8',
      aurora: ['rgba(184, 212, 238, 0.56)', 'rgba(205, 210, 238, 0.48)', 'rgba(188, 226, 228, 0.46)'],
      swatch: 'linear-gradient(135deg, #eff3f8 0%, #cfe0f2 55%, #dce4f4 100%)',
    },
    {
      id: 'ivory',
      name: 'Ivory',
      zh: '暖白',
      theme: 'light',
      solid: '#f6f3ec',
      gradient:
        'radial-gradient(ellipse 76% 60% at 18% 15%, rgba(232, 220, 200, 0.54), transparent 62%), radial-gradient(ellipse 68% 58% at 84% 24%, rgba(227, 216, 230, 0.40), transparent 64%), radial-gradient(ellipse 64% 52% at 50% 90%, rgba(212, 226, 220, 0.36), transparent 60%), #f6f3ec',
      aurora: ['rgba(232, 220, 200, 0.56)', 'rgba(227, 216, 230, 0.46)', 'rgba(212, 226, 220, 0.44)'],
      swatch: 'linear-gradient(135deg, #f6f3ec 0%, #ece3d4 55%, #e6dfd8 100%)',
    },
    {
      id: 'sage',
      name: 'Sage',
      zh: '鼠尾草绿',
      theme: 'light',
      solid: '#edf2ee',
      gradient:
        'radial-gradient(ellipse 76% 60% at 18% 16%, rgba(196, 217, 204, 0.52), transparent 62%), radial-gradient(ellipse 68% 58% at 82% 24%, rgba(204, 214, 223, 0.40), transparent 64%), radial-gradient(ellipse 64% 52% at 50% 90%, rgba(211, 223, 209, 0.40), transparent 60%), #edf2ee',
      aurora: ['rgba(196, 217, 204, 0.56)', 'rgba(204, 214, 223, 0.48)', 'rgba(211, 223, 209, 0.48)'],
      swatch: 'linear-gradient(135deg, #edf2ee 0%, #d2e2d7 55%, #d9e4dc 100%)',
    },
    {
      id: 'lavender',
      name: 'Lavender',
      zh: '灰紫',
      theme: 'light',
      solid: '#f1eff7',
      gradient:
        'radial-gradient(ellipse 76% 60% at 18% 15%, rgba(213, 205, 232, 0.52), transparent 62%), radial-gradient(ellipse 68% 58% at 84% 24%, rgba(200, 214, 234, 0.42), transparent 64%), radial-gradient(ellipse 64% 52% at 50% 90%, rgba(223, 210, 230, 0.38), transparent 60%), #f1eff7',
      aurora: ['rgba(213, 205, 232, 0.56)', 'rgba(200, 214, 234, 0.48)', 'rgba(223, 210, 230, 0.46)'],
      swatch: 'linear-gradient(135deg, #f1eff7 0%, #dcd5ec 55%, #d6dfee 100%)',
    },
  ];

  /* ========================================================================
     2. Bilingual Copy (ZH / EN)
     ======================================================================== */
  let currentLang = 'zh';
  let activeVersion = 'v1.5.1';

  const I18N = {
    zh: {
      'nav.workbench': '交互预览',
      'nav.craft': '核心架构',
      'nav.presets': '光影预设',
      'nav.download': '下载',
      'nav.cta': '下载',
      'hero.eyebrow': `${activeVersion} 发布 · 双栏空间索引与图表公式整块一体化跳转`,
      'hero.title1': '以光影重塑',
      'hero.title2': '安静而精准的 LaTeX 创作空间',
      'hero.sub':
        'PrismTeX 是一款遵循 Liquid Glass 空间层次的桌面端 LaTeX 编辑器。无闪烁实时 PDF 预览、0.01ms 双栏纯 TypeScript SyncTeX、图片表格与公式整块框选、MathLive 公式工坊与 3D 磨砂档案柜融为一体。',
      'hero.download': `下载 Windows 安装包 (${activeVersion})`,
      'hero.source': '浏览 GitHub 源码',
      'hero.meta': 'Windows 10/11 x64 · 内置一键安装 Tectonic · 离线字体与本地存储 · 自动更新',
      'wb.hint': '直接点击右侧双栏论文中的段落、Figure 1、Table 1 或公式块，体验整块框选与双向光束跳转',
      'wb.invert': '护眼反色',
      'metric.1': '双栏空间索引反查均值，千节点论文瞬时响应',
      'metric.2': '栏缝同栏亲和判定，彻底杜绝双栏跨栏误跳',
      'metric.3': 'Typora 级无边界 KaTeX 公式即时预览',
      'metric.4': '光学平直内容面 + 边缘折射浮动交互层',
      'craft.title': '每一处细节，都为学术写作而克制打磨',
      'craft.desc':
        '拒绝繁杂工具栏与视觉噪音。正文和 PDF 保持光学绝对平直清晰，只把折射光影留给最轻盈的浮动层与物理反馈。',
      'card1.title': '图片、表格与公式整块一体化框选',
      'card1.copy':
        '零外部 CLI 纯 TypeScript 解析器，自动识别 figure / figure* / table / table* / tabular / equation / align / \\[...\\] 与独立插图。无论点击图片中心空白、表格横线还是公式任意位置，均将整块完整框选并直达整个代码块。',
      'card2.title': '悬浮所见即所得公式工坊',
      'card2.copy':
        '双击渲染公式或按 Ctrl+Shift+M 呼出无遮罩悬浮窗口。内置离线字体、智能快捷符号、可视化矩阵编辑以及“指哪插哪”点选插入模式。',
      'card3.title': '3D 侧视磨砂物理档案柜',
      'card3.copy':
        '平行导轨上的亚克力磨砂文件夹，具备真实左右遮挡、阻尼弹簧推开与翻页展开预览。自动记忆上次项目、打开标签与编译状态，移除绝不误删磁盘文件。',
      'card4.title': '一键内置 Tectonic，零污染隔离编译',
      'card4.copy':
        '自动探测本机全部主流 TeX 引擎，也支持零配置一键下载轻量 Tectonic。所有 .aux、.log、.synctex.gz 均隔离在临时构建目录，让你的论文文件夹永远干净如初；配合零闪烁离屏预渲染与 GitHub Releases 自动更新。',
      'presets.title': '8 套光影预设，实时切换整页氛围',
      'presets.desc':
        '4 套深色沉静夜幕与 4 套浅色护眼纸感，支持动态极光、零 GPU 静态渐变与纯色模式。点击下方任意预设，立即在本页感受真实材质变化。',
      'dl.title': '立即体验 PrismTeX',
      'dl.desc':
        '开箱即用的 Windows NSIS 安装包，内置应用内自动更新与完整中文/学术论文模板。完全本地运行，所有源码与数据始终留在你的设备中。',
      'dl.btn': `下载 PrismTeX Setup (${activeVersion})`,
      'dl.all': '查看全部版本记录',
      'kbd.save': '保存并编译',
      'kbd.fwd': '正向定位 PDF',
      'kbd.inv': '反向整块跳转',
      'kbd.math': '公式工坊',
      'kbd.proj': '玻璃档案柜',
      'kbd.diag': '编译诊断',
    },
    en: {
      'nav.workbench': 'Workbench',
      'nav.craft': 'Architecture',
      'nav.presets': 'Presets',
      'nav.download': 'Download',
      'nav.cta': 'Download',
      'hero.eyebrow': `${activeVersion} Released · Two-Column Spatial Index & Whole-Block SyncTeX`,
      'hero.title1': 'Liquid Glass Optics',
      'hero.title2': 'for Calm, Precise LaTeX Writing.',
      'hero.sub':
        'PrismTeX is a standalone desktop LaTeX editor crafted with a 3-layer Liquid Glass hierarchy. Zero-flash live PDF preview, 0.01ms two-column pure TypeScript SyncTeX, whole-block figure & table framing, MathLive studio, and a 3D acrylic file drawer.',
      'hero.download': `Download for Windows (${activeVersion})`,
      'hero.source': 'Explore on GitHub',
      'hero.meta': 'Windows 10/11 x64 · One-Click Managed Tectonic · Offline Fonts · Auto-Updates',
      'wb.hint': 'Click any paragraph, Figure 1, Table 1, or Equation (1) on the two-column PDF to try whole-block SyncTeX',
      'wb.invert': 'Dark Invert',
      'metric.1': 'Average two-column spatial SyncTeX inverse lookup latency',
      'metric.2': 'Column-affinity gutter lock eliminates cross-column mis-jumps',
      'metric.3': 'Seamless Typora-grade borderless KaTeX preview modes',
      'metric.4': 'Optically flat reading panes paired with refractive floating chrome',
      'craft.title': 'Restrained Craftsmanship Built for Research',
      'craft.desc':
        'No bloated toolbars or visual glare. Source code and PDF canvas stay optically flat and razor-sharp, reserving refraction for lightweight floating chrome.',
      'card1.title': 'Whole-Block Figure, Table & Equation Selection',
      'card1.copy':
        'Zero-CLI pure TypeScript parser unifying figure, figure*, table, table*, tabular, equation, align, \\[...\\], and standalone graphics. Click inside an image, rule, caption, or equation to frame the entire block and jump straight to its full LaTeX code.',
      'card2.title': 'Floating WYSIWYG Formula Studio',
      'card2.copy':
        'Double-click any rendered equation or press Ctrl+Shift+M for a non-blocking MathLive window with offline fonts, smart shortcuts, live matrix row/column editing, and click-to-insert targeting.',
      'card3.title': 'Glass Archive 3D File Drawer',
      'card3.copy':
        'Oblique parallel-rail frosted acrylic folders with true L→R occlusion, damped spring parting, and spine-hinged unfold preview. Restores sessions cleanly and never deletes disk files on remove.',
      'card4.title': 'Zero-Config Multi-Engine & Isolated Builds',
      'card4.copy':
        'Auto-detects Tectonic, XeLaTeX, pdfLaTeX, LuaLaTeX, and latexmk—or installs managed Tectonic in one click. Intermediate artifacts stay isolated in temp builds so your paper folder stays pristine.',
      'presets.title': '8 Curated Ambient Presets, Live on This Page',
      'presets.desc':
        'Four serene dark palettes and four glare-free light palettes supporting WebGL aurora, zero-GPU gradient, and solid fills. Click any preset below to transform the entire page.',
      'dl.title': 'Start Writing with PrismTeX',
      'dl.desc':
        'Ready-to-run Windows NSIS installer with GitHub Releases auto-updates and built-in academic templates. 100% local files, zero telemetry.',
      'dl.btn': `Download PrismTeX Setup (${activeVersion})`,
      'dl.all': 'View All Releases',
      'kbd.save': 'Save & Compile',
      'kbd.fwd': 'Forward Sync',
      'kbd.inv': 'Whole-Block Jump',
      'kbd.math': 'Formula Studio',
      'kbd.proj': 'Glass Archive',
      'kbd.diag': 'Diagnostics',
    },
  };

  function applyLanguage(lang) {
    currentLang = lang;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    const dict = I18N[lang];
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key && dict[key]) el.textContent = dict[key];
    });
    const langBtn = document.getElementById('lang-toggle');
    if (langBtn) langBtn.textContent = lang === 'zh' ? 'EN' : '中文';
    renderPresetsGrid();
  }

  /* ========================================================================
     3. Preset Application & Live Swatch Grid
     ======================================================================== */
  let activePresetId = 'obsidian';

  function applyPreset(presetId) {
    const preset = PRESETS.find((p) => p.id === presetId) || PRESETS[0];
    activePresetId = preset.id;
    const root = document.documentElement;
    root.setAttribute('data-theme', preset.theme);
    root.style.setProperty('--bg-solid', preset.solid);
    root.style.setProperty('--bg-gradient', preset.gradient);
    root.style.setProperty('--aurora-a', preset.aurora[0]);
    root.style.setProperty('--aurora-b', preset.aurora[1]);
    root.style.setProperty('--aurora-c', preset.aurora[2]);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', preset.solid);

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.presetId === preset.id);
    });
  }

  function renderPresetsGrid() {
    const grid = document.getElementById('presets-grid');
    if (!grid) return;
    grid.innerHTML = '';
    PRESETS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-btn${p.id === activePresetId ? ' is-selected' : ''}`;
      btn.dataset.presetId = p.id;
      btn.innerHTML = `
        <span class="preset-swatch" style="background: ${p.swatch}"></span>
        <span>
          <div class="preset-name">${p.name}</div>
          <div class="preset-sub">${currentLang === 'zh' ? p.zh : p.theme === 'dark' ? 'Dark Glass' : 'Light Paper'}</div>
        </span>
      `;
      btn.addEventListener('click', () => applyPreset(p.id));
      grid.appendChild(btn);
    });
  }

  /* ========================================================================
     4. Interactive Bidirectional SyncTeX Workbench & DynamicStatusIsland
     ======================================================================== */
  const TARGET_META = {
    intro: { zh: '左栏正文 · L11–L14 · 0.01ms', en: 'Left Column · L11–L14 · 0.01ms', isBlock: false },
    figure: { zh: '整块框选 · Figure 1 (L16–L21)', en: 'Whole Block · Figure 1 (L16–L21)', isBlock: true },
    table: { zh: '整块框选 · Table 1 (L23–L30)', en: 'Whole Block · Table 1 (L23–L30)', isBlock: true },
    method: { zh: '右栏正文 · L32–L34 · 0.01ms', en: 'Right Column · L32–L34 · 0.01ms', isBlock: false },
    equation: { zh: '公式整块 · Equation (1) (L35–L37)', en: 'Equation Block · Eq. (1) (L35–L37)', isBlock: true, isEq: true },
  };

  const wbBody = document.getElementById('wb-body');
  const beamPath = document.getElementById('sync-beam-path');
  const beamFrom = document.getElementById('sync-beam-from');
  const beamTo = document.getElementById('sync-beam-to');
  const island = document.getElementById('wb-island');
  const islandText = document.getElementById('wb-island-text');

  let islandCollapseTimer = null;
  let islandHovering = false;
  let userInteractedWorkbench = false;

  function setIslandStatus(text, isSync = false) {
    if (!island || !islandText) return;
    islandText.textContent = text;
    island.classList.remove('is-orb');
    island.classList.toggle('is-sync', isSync);
    if (islandCollapseTimer) clearTimeout(islandCollapseTimer);
    islandCollapseTimer = setTimeout(() => {
      if (!islandHovering) {
        island.classList.remove('is-sync');
        island.classList.add('is-orb');
      }
    }, 3400);
  }

  if (island) {
    island.addEventListener('mouseenter', () => {
      islandHovering = true;
      island.classList.remove('is-orb');
    });
    island.addEventListener('mouseleave', () => {
      islandHovering = false;
      if (islandCollapseTimer) clearTimeout(islandCollapseTimer);
      islandCollapseTimer = setTimeout(() => {
        if (!islandHovering) island.classList.add('is-orb');
      }, 900);
    });
  }

  function fireSyncBeam(fromEl, toEl) {
    if (!wbBody || !beamPath || !beamFrom || !beamTo || !fromEl || !toEl) return;
    const stageRect = wbBody.getBoundingClientRect();
    const fRect = fromEl.getBoundingClientRect();
    const tRect = toEl.getBoundingClientRect();

    const x1 = fRect.left - stageRect.left + fRect.width * 0.5;
    const y1 = fRect.top - stageRect.top + fRect.height * 0.5;
    const x2 = tRect.left - stageRect.left + tRect.width * 0.5;
    const y2 = tRect.top - stageRect.top + tRect.height * 0.5;

    const midX = (x1 + x2) / 2;
    const curveLift = Math.min(48, Math.abs(x2 - x1) * 0.14);
    const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${midX.toFixed(1)} ${(Math.min(y1, y2) - curveLift).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;

    beamPath.classList.remove('is-firing');
    beamFrom.classList.remove('is-firing');
    beamTo.classList.remove('is-firing');

    beamPath.setAttribute('d', d);
    const len = typeof beamPath.getTotalLength === 'function' ? Math.ceil(beamPath.getTotalLength()) : 340;
    beamPath.style.setProperty('--beam-len', `${len}`);
    beamPath.style.strokeDasharray = `${len}`;
    beamFrom.setAttribute('cx', x1.toFixed(1));
    beamFrom.setAttribute('cy', y1.toFixed(1));
    beamTo.setAttribute('cx', x2.toFixed(1));
    beamTo.setAttribute('cy', y2.toFixed(1));

    // Force reflow so keyframe restarts cleanly
    void beamPath.getBoundingClientRect();
    beamPath.classList.add('is-firing');
    beamFrom.classList.add('is-firing');
    beamTo.classList.add('is-firing');
  }

  function triggerSync(targetKey, direction) {
    const meta = TARGET_META[targetKey];
    if (!meta) return;

    // Clear previous highlights
    document.querySelectorAll('.pdf-target').forEach((el) => {
      el.classList.remove('is-active-line', 'is-active-block');
    });
    document.querySelectorAll('.code-line').forEach((el) => {
      el.classList.remove('is-sync-line', 'is-sync-block', 'is-sync-block-eq', 'is-sync-block-start', 'is-sync-block-end');
    });

    // Highlight PDF target
    const pdfEl = document.querySelector(`.pdf-target[data-pdf-target="${targetKey}"]`);
    if (pdfEl) {
      pdfEl.classList.add(meta.isBlock ? 'is-active-block' : 'is-active-line');
    }

    // Highlight Code lines (whole block or line range)
    const codeLines = Array.from(document.querySelectorAll(`.code-line[data-target="${targetKey}"]`));
    codeLines.forEach((lineEl, idx) => {
      if (meta.isBlock) {
        lineEl.classList.add('is-sync-block');
        if (meta.isEq) lineEl.classList.add('is-sync-block-eq');
        if (idx === 0) lineEl.classList.add('is-sync-block-start');
        if (idx === codeLines.length - 1) lineEl.classList.add('is-sync-block-end');
      } else {
        lineEl.classList.add('is-sync-line');
      }
    });

    const midCodeEl = codeLines[Math.floor(codeLines.length / 2)] || codeLines[0];
    if (direction === 'pdf-to-code') {
      fireSyncBeam(pdfEl, midCodeEl);
    } else {
      fireSyncBeam(midCodeEl, pdfEl);
    }

    setIslandStatus(currentLang === 'zh' ? meta.zh : meta.en, true);
  }

  // Bind PDF clicks (inverse sync)
  document.querySelectorAll('.pdf-target').forEach((el) => {
    el.addEventListener('click', () => {
      userInteractedWorkbench = true;
      const target = el.getAttribute('data-pdf-target');
      if (target) triggerSync(target, 'pdf-to-code');
    });
  });

  // Bind Code line clicks (forward sync)
  document.querySelectorAll('.code-line[data-target]').forEach((el) => {
    el.addEventListener('click', () => {
      userInteractedWorkbench = true;
      const target = el.getAttribute('data-target');
      if (target) triggerSync(target, 'code-to-pdf');
    });
  });

  // PDF Dark Smart Invert toggle
  const invertBtn = document.getElementById('wb-invert-btn');
  const pdfSheet = document.getElementById('pdf-sheet');
  if (invertBtn && pdfSheet) {
    invertBtn.addEventListener('click', () => {
      const next = !pdfSheet.classList.contains('is-dark-invert');
      pdfSheet.classList.toggle('is-dark-invert', next);
      invertBtn.classList.toggle('is-active', next);
    });
  }

  /* ========================================================================
     5. Interactive Glass Archive 3D Side-View Drawer
     ======================================================================== */
  const drawerFolders = Array.from(document.querySelectorAll('.acrylic-folder'));
  const drawerStatus = document.getElementById('drawer-status');

  function activateFolder(index) {
    drawerFolders.forEach((folder, i) => {
      folder.classList.toggle('is-active', i === index);
      folder.classList.toggle('shift-left', i < index);
      folder.classList.toggle('shift-right', i > index);
    });
    if (drawerStatus && drawerFolders[index]) {
      drawerStatus.textContent = drawerFolders[index].getAttribute('data-folder') || '';
    }
  }

  drawerFolders.forEach((folder, idx) => {
    folder.addEventListener('mouseenter', () => activateFolder(idx));
    folder.addEventListener('click', () => activateFolder(idx));
  });

  /* ========================================================================
     6. Header Controls (Language & Quick Light/Dark Toggle)
     ======================================================================== */
  const langToggle = document.getElementById('lang-toggle');
  if (langToggle) {
    langToggle.addEventListener('click', () => {
      applyLanguage(currentLang === 'zh' ? 'en' : 'zh');
    });
  }

  const themeQuickToggle = document.getElementById('theme-quick-toggle');
  if (themeQuickToggle) {
    themeQuickToggle.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      applyPreset(isDark ? 'arctic' : 'obsidian');
    });
  }

  /* ========================================================================
     7. Scroll Reveal & Initial Guided Demo Pulse
     ======================================================================== */
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  /* ========================================================================
     8. Live GitHub Releases API Lookup (binds direct Windows installer .exe)
     ======================================================================== */
  async function syncLatestRelease() {
    try {
      const res = await fetch('https://api.github.com/repos/ztmylv/PrismTeX/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.tag_name) return;

      activeVersion = data.tag_name;
      I18N.zh['hero.eyebrow'] = `${activeVersion} 发布 · 双栏空间索引与图表公式整块一体化跳转`;
      I18N.zh['hero.download'] = `下载 Windows 安装包 (${activeVersion})`;
      I18N.zh['dl.btn'] = `下载 PrismTeX Setup (${activeVersion})`;
      I18N.en['hero.eyebrow'] = `${activeVersion} Released · Two-Column Spatial Index & Whole-Block SyncTeX`;
      I18N.en['hero.download'] = `Download for Windows (${activeVersion})`;
      I18N.en['dl.btn'] = `Download PrismTeX Setup (${activeVersion})`;

      const navVer = document.getElementById('nav-version');
      if (navVer) navVer.textContent = activeVersion;
      const kicker = document.getElementById('release-kicker');
      if (kicker) kicker.textContent = `RELEASE ${activeVersion.toUpperCase()} · WINDOWS X64`;

      const exeAsset = Array.isArray(data.assets)
        ? data.assets.find((a) => typeof a.name === 'string' && a.name.endsWith('.exe'))
        : null;
      const downloadUrl = (exeAsset && exeAsset.browser_download_url) || data.html_url;
      if (downloadUrl) {
        document.querySelectorAll('.js-download-link').forEach((link) => {
          link.setAttribute('href', downloadUrl);
        });
      }
      applyLanguage(currentLang);
    } catch {
      // Keep default fallback links cleanly
    }
  }

  // Boot
  renderPresetsGrid();
  applyPreset('obsidian');
  activateFolder(1);
  syncLatestRelease();

  // Play one gentle showcase demo jump shortly after load if user hasn't clicked yet
  setTimeout(() => {
    if (!userInteractedWorkbench) {
      triggerSync('figure', 'pdf-to-code');
    }
  }, 950);
})();
