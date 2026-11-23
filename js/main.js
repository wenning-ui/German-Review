import { loadJson } from './data.js';
import { initNouns } from './modules/nouns.js';
import { initVerbs } from './modules/verbs.js';
import { initNavigation } from './modules/navigation.js';

// 入口只負責啟動各個獨立模組。
initNouns(loadJson);
initVerbs(loadJson);
initNavigation();
