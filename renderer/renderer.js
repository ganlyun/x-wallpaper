async function refreshUI() {
  const state = await window.api.getState();
  const today = state.history && state.history[0];
  const todayCover = document.getElementById('todayCover');
  const todayMeta = document.getElementById('todayMeta');
  const todaySource = document.getElementById('todaySource');
  if (today) {
    // prefer local file path for stable preview
    const coverPath = today.file ? (`file://${today.file}`) : today.src;
    todayCover.innerHTML = '';
    const img = document.createElement('img');
    img.src = coverPath;
    img.alt = '今日壁纸';
    img.onload = () => {
      todayCover.classList.add('loaded');
    };
    todayCover.appendChild(img);
    todayMeta.textContent = `${today.date}`;
    todaySource.textContent = `来源: ${today.src}`;
  } else {
    todayCover.style.backgroundImage = '';
    todayMeta.textContent = '尚未获取壁纸';
    todaySource.textContent = '';
  }

  const grid = document.getElementById('historyGrid');
  grid.innerHTML = '';
  (state.history || []).forEach((h, idx) => {
    const el = document.createElement('div');
    el.className = 'thumb';
    const thumbPath = h.file ? (`file://${h.file}`) : h.src;
    el.style.backgroundImage = `url(${thumbPath})`;
    el.dataset.src = h.src || '';
    el.dataset.file = h.file || '';
    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = h.date;
    el.appendChild(label);
    el.addEventListener('click', () => openViewer(el.dataset));
    grid.appendChild(el);
    // staggered appearance
    setTimeout(() => el.classList.add('visible'), idx * 80 + 60);
  });
}

document.getElementById('setTodayBtn').addEventListener('click', async () => {
  const state = await window.api.getState();
  const today = state.history && state.history[0];
  if (!today) return alert('今日无壁纸可设置');
  const file = today.file || today.src;
  const res = await window.api.setWallpaper({ file });
  if (res && res.error) alert('设为壁纸失败：' + res.error);
  else alert('已设置为壁纸');
});

document.getElementById('downloadToday').addEventListener('click', async () => {
  const state = await window.api.getState();
  const today = state.history && state.history[0];
  if (!today) return alert('当前无壁纸可下载');
  const file = today.file || today.src || '';
  if (!file) return alert('无可用文件');
  // For now show path to user; platform-specific reveal can be added.
  alert('图片路径：' + file);
});

function openViewer(data) {
  const modal = document.getElementById('viewerModal');
  const img = document.getElementById('viewerImg');
  let src = data.file || data.src || '';
  if (src && src.startsWith('/')) src = `file://${src}`;
  // if local tag like local:filename, try to resolve to file in assets/fallback
  if (src && src.startsWith('local:')) {
    const fname = src.slice(6);
    src = `file://${window.location.origin}/${'assets/fallback/' + fname}`;
  }
  img.src = src;
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  // attach data for set-as
  modal.dataset.file = data.file || data.src || '';
}

document.getElementById('closeViewer').addEventListener('click', () => {
  const modal = document.getElementById('viewerModal');
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
});

document.getElementById('setAsBtn').addEventListener('click', async () => {
  const modal = document.getElementById('viewerModal');
  const file = modal.dataset.file || '';
  const res = await window.api.setWallpaper({ file });
  if (res && res.error) alert('设为壁纸失败：' + res.error);
  else alert('已设置为壁纸');
});

document.getElementById('refreshBtn').addEventListener('click', async () => {
  const btn = document.getElementById('refreshBtn');
  btn.disabled = true;
  const res = await window.api.fetchNew({ force: true });
  if (res && res.error) {
    const todayMeta = document.getElementById('todayMeta');
    todayMeta.textContent = `获取失败: ${res.error}`;
  }
  await refreshUI();
  btn.disabled = false;
});

document.getElementById('prefsBtn').addEventListener('click', async () => {
  const modal = document.getElementById('prefsModal');
  const state = await window.api.getState();
  document.getElementById('queryInput').value = state.prefs && state.prefs.query || '';
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
});

document.getElementById('closePrefs').addEventListener('click', () => {
  const modal = document.getElementById('prefsModal');
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
});

document.getElementById('savePrefs').addEventListener('click', async () => {
  const query = document.getElementById('queryInput').value || '';
  await window.api.setPrefs({ query });
  document.getElementById('prefsModal').classList.remove('show');
  await window.api.fetchNew({ force: true });
  await refreshUI();
});

window.addEventListener('DOMContentLoaded', () => {
  // page enter animation
  document.querySelector('.app').classList.add('ready');
  refreshUI();
});
