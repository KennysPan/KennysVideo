// 全局变量
// Seed before rendering the home tab or the source checkboxes. An empty saved list is intentional.
if (localStorage.getItem('selectedAPIs') === null) {
    const normalSources = Object.keys(API_SITES).filter(key => !API_SITES[key].adult);
    localStorage.setItem('selectedAPIs', JSON.stringify(normalSources));
}
if (localStorage.getItem('doubanEnabled') === null) localStorage.setItem('doubanEnabled', 'true');
let selectedAPIs = JSON.parse(localStorage.getItem('selectedAPIs'));
let customAPIs = JSON.parse(localStorage.getItem('customAPIs') || '[]'); // 存储自定义API列表

// 添加当前播放的集数索引
let currentEpisodeIndex = 0;
// 添加当前视频的所有集数
let currentEpisodes = [];
// Keep the provider's episode labels alongside URLs so variety shows and
// specials retain names such as "先导片" instead of being renamed 第X集.
let currentEpisodeNames = [];
// 添加当前视频的标题
let currentVideoTitle = '';
// 全局变量用于倒序状态
let episodesReversed = false;

// Note: window.currentDetailContext was removed as per previous comments in the original app.js
// If any other global variables are identified as needed during further refactoring, they can be added here.
