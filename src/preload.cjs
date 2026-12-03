const { contextBridge, ipcRenderer } = require('electron');
const listen = channel => callback => { const listener = (_event, data) => callback(data); ipcRenderer.on(channel, listener); return () => ipcRenderer.removeListener(channel, listener); };
contextBridge.exposeInMainWorld('nurim',Object.freeze({
  init:()=>ipcRenderer.invoke('init'), send:(question,options)=>ipcRenderer.invoke('send',question,options),
  folders:()=>ipcRenderer.invoke('folders'), docsIndex:fresh=>ipcRenderer.invoke('docs-index',fresh===true), folderAdd:()=>ipcRenderer.invoke('folder-add'), folderRemove:index=>ipcRenderer.invoke('folder-remove',index), stop:()=>ipcRenderer.invoke('stop'),
  sendVoice:(wav,seconds)=>ipcRenderer.invoke('send-voice',wav,seconds), speak:text=>ipcRenderer.invoke('speak',text), micAccess:()=>ipcRenderer.invoke('mic-access'),
  petMood:state=>ipcRenderer.invoke('pet-mood',state),
  reset:()=>ipcRenderer.invoke('reset'), settings:()=>ipcRenderer.invoke('settings'), saveSettings:value=>ipcRenderer.invoke('save-settings',value),
  parentUnlock:pin=>ipcRenderer.invoke('parent-unlock',pin), parentLock:()=>ipcRenderer.invoke('parent-lock'), parentSet:(pin,again)=>ipcRenderer.invoke('parent-set',pin,again), parentRemove:()=>ipcRenderer.invoke('parent-remove'),
  hide:()=>ipcRenderer.invoke('hide'), toggle:()=>ipcRenderer.invoke('toggle'), quit:()=>ipcRenderer.invoke('quit'),
  copy:text=>ipcRenderer.invoke('copy',text),
  jobs:()=>ipcRenderer.invoke('jobs'), jobsConfigure:value=>ipcRenderer.invoke('jobs-configure',value), jobsSuggest:()=>ipcRenderer.invoke('jobs-suggest'), jobsLocate:()=>ipcRenderer.invoke('jobs-locate'), jobsRead:()=>ipcRenderer.invoke('jobs-read'), jobsStatus:(id,status)=>ipcRenderer.invoke('jobs-status',id,status), jobsLink:(id,kind)=>ipcRenderer.invoke('jobs-link',id,kind), jobsOffer:id=>ipcRenderer.invoke('jobs-offer',id), jobsBadge:picture=>ipcRenderer.invoke('jobs-badge',picture), feedback:good=>ipcRenderer.invoke('feedback',good), exportChat:()=>ipcRenderer.invoke('export'),
  docOpen:file=>ipcRenderer.invoke('doc-open',file), docShow:file=>ipcRenderer.invoke('doc-show',file),
  memory:()=>ipcRenderer.invoke('memory'), memorySet:on=>ipcRenderer.invoke('memory-set',on), memoryRemove:index=>ipcRenderer.invoke('memory-remove',index), memoryClear:()=>ipcRenderer.invoke('memory-clear'),
  checkUpdate:()=>ipcRenderer.invoke('check-update'), installUpdate:()=>ipcRenderer.invoke('install-update'),
  openLink:name=>ipcRenderer.invoke('open-link',name), openLive:()=>ipcRenderer.invoke('open-live'), characterChanged:()=>ipcRenderer.invoke('character-changed'),
  movePet:point=>ipcRenderer.invoke('move-pet',point), petActive:()=>ipcRenderer.invoke('pet-active'),
  historyList:query=>ipcRenderer.invoke('history-list',query), historyOpen:id=>ipcRenderer.invoke('history-open',id),
  historyDelete:id=>ipcRenderer.invoke('history-delete',id), historyClear:()=>ipcRenderer.invoke('history-clear'),
  practice:()=>ipcRenderer.invoke('practice'), practiceGenerate:options=>ipcRenderer.invoke('practice-generate',options),
  practiceDue:deckId=>ipcRenderer.invoke('practice-due',deckId), practiceReview:(deckId,cardId,grade)=>ipcRenderer.invoke('practice-review',deckId,cardId,grade),
  practiceQuizDone:result=>ipcRenderer.invoke('practice-quiz-done',result), practiceDeckDelete:id=>ipcRenderer.invoke('practice-deck-delete',id),
  practiceOptions:value=>ipcRenderer.invoke('practice-options',value), practiceMood:state=>ipcRenderer.invoke('practice-mood',state),
  reminderAdd:value=>ipcRenderer.invoke('reminder-add',value), reminderDelete:id=>ipcRenderer.invoke('reminder-delete',id),
  attachPick:()=>ipcRenderer.invoke('attach-pick'), attachData:(name,data)=>ipcRenderer.invoke('attach-data',name,data),
  attachScreen:()=>ipcRenderer.invoke('attach-screen'), attachRemove:id=>ipcRenderer.invoke('attach-remove',id),
  onMood:listen('mood'), onJobs:listen('jobs'), onExplain:listen('explain'), onUpdate:listen('update-status'), onPanel:listen('open-panel'), onReminder:listen('reminder'), onFilesStep:listen('files-step')
}));
