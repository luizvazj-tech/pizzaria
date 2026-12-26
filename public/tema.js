/* aplica o tema escolhido antes de desenhar a página */
try { const t = localStorage.getItem('pz_tema'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { }
