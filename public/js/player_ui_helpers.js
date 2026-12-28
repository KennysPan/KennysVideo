// Player UI Helper Functions

function showError(message) {
    document.getElementById('retryPlayback').hidden = !currentVideoUrl;
    document.getElementById('loading').style.display = 'none';
    document.getElementById('error').style.display = 'flex';
    document.getElementById('error-message').textContent = message;
}

function updateEpisodeInfo() {
    document.getElementById('episodeInfo').textContent = currentEpisodes.length
        ? '第 ' + (currentEpisodeIndex + 1) + '/' + currentEpisodes.length + ' 集' : '无集数信息';
}

function updateButtonStates() {
    document.getElementById('prevButton').disabled = currentEpisodeIndex <= 0;
    document.getElementById('nextButton').disabled = currentEpisodeIndex + 1 >= currentEpisodes.length;
}

function renderEpisodes() {
    const list = document.getElementById('episodesList');
    if (!currentEpisodes.length) {
        list.textContent = '没有可用的集数';
        return;
    }
    // Preserve keyboard focus and scroll position when a long series changes episodes.
    const order = episodesReversed ? 'reverse' : 'normal';
    if (list.dataset.order !== order || list.childElementCount !== currentEpisodes.length) {
        const fragment = document.createDocumentFragment();
        currentEpisodes.forEach((_, i) => {
            const index = episodesReversed ? currentEpisodes.length - i - 1 : i;
            const button = document.createElement('button');
            button.type = 'button';
            button.id = 'episode-' + index;
            button.className = 'episode-btn px-4 py-2 text-center';
            button.textContent = episodeLabel(index);
            button.addEventListener('click', () => playEpisode(index));
            fragment.append(button);
        });
        list.replaceChildren(fragment);
        list.dataset.order = order;
    }
    const previous = list.querySelector('.episode-active');
    if (previous) {
        previous.classList.remove('episode-active');
        previous.removeAttribute('aria-current');
    }
    const current = document.getElementById('episode-' + currentEpisodeIndex);
    current.classList.add('episode-active');
    current.setAttribute('aria-current', 'true');
}

function updateOrderButton() {
    const orderText = document.getElementById('orderText');
    const orderIcon = document.getElementById('orderIcon');
    
    if (orderText && orderIcon) {
        orderText.textContent = episodesReversed ? '正序排列' : '倒序排列';
        orderIcon.style.transform = episodesReversed ? 'rotate(180deg)' : '';
    }
}

function episodeLabel(index) {
    return String(currentEpisodeNames[index] || '').trim() || '第' + (index + 1) + '集';
}

function showPositionRestoreHint(player, position) {
    const hint = document.createElement('div');
    hint.className = 'player-resume';
    hint.setAttribute('role', 'status');
    hint.textContent = '已续播至 ' + formatTime(position);
    const restart = document.createElement('button');
    restart.type = 'button';
    restart.textContent = '从头播放';
    hint.append(restart);
    player.container.append(hint);
    const timer = setTimeout(dismiss, 5000);
    function dismiss() {
        clearTimeout(timer);
        player.container.removeEventListener('player-source-change', dismiss);
        player.container.removeEventListener('player-gesture-start', dismiss);
        hint.remove();
    }
    restart.addEventListener('click', () => {
        player.video.currentTime = 0;
        saveCurrentProgress();
        dismiss();
    });
    player.container.addEventListener('player-source-change', dismiss);
    player.container.addEventListener('player-gesture-start', dismiss);
}

function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const pad = n => String(n).padStart(2, '0');
    return (hours ? hours + ':' : '') + pad(minutes) + ':' + pad(Math.floor(seconds % 60));
}
