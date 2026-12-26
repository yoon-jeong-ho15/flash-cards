const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {createHarness,seed}=require('./support.cjs');
const {DELETE_FIELD}=require('../../../tests/learned-sync-fixture.cjs');

test('cloud reads never delete or migrate documents, and writes check account ownership',async()=>{
  const operations=[];let commits=0;
  const auth={currentUser:{uid:'a'}};
  const snapshots={flashcard_folders:[{id:'f1',title:'folder',color:'red',icon:'star',createdAt:1}],flashcard_sets:seed.data().sets,
    flashcard_cards:[...seed.data().cards,{...seed.card,id:'orphan',setId:'missing'}]};
  const firestore={
    collection:(_db,name)=>name,query:name=>name,where:()=>{},doc:(_db,name,id)=>({name,id}),
    runTransaction: async () => undefined, getDocsFromServer:async name=>({docs:snapshots[name].map(item=>({id:item.id,data:()=>item}))}),
    deleteField:()=>DELETE_FIELD,
    deleteDoc:async ref=>{operations.push({type:'delete',ref});},
    writeBatch:()=>({set:(ref,data)=>operations.push({type:'set',ref,data}),delete:ref=>operations.push({type:'delete',ref}),
      commit:async()=>{commits++;}}),
  };
  const h=createHarness({},new Map(),{
    [path.resolve(__dirname,'../src/services/flashcardService.ts')]:null,
    [path.resolve(__dirname,'../src/lib/firebase.ts')]:{db:{},auth,isFirebaseConfigured:true},
    'firebase/firestore':firestore,
  });
  const {flashcardService}=h.load(path.join(h.root,'services/flashcardService.ts'));
  const data=await flashcardService.fetchAllData('a');
  assert.equal(data.cards.length,2);
  assert.deepEqual([data.folders[0].color,data.folders[0].icon],['red','star']);
  assert.equal(data.sets[0].description,undefined);
  assert.equal(commits,0);
  const snapshot=seed.snapshot();snapshot.pendingSync={...snapshot.pendingSync,setIds:['s1'],cardIds:['c1'],deletedCardIds:['c2']};
  await flashcardService.commitChanges(snapshot,'a',()=>true);
  assert.equal(commits,1);
  assert.equal(operations.filter(op=>op.type==='set').length,2);
  assert.equal(operations.find(op=>op.ref.id==='c1').data.frontImageUrl,null);
  assert.ok(operations.filter(op=>op.type==='set').every(op=>op.data.userId==='a'));
  auth.currentUser.uid='b';
  await assert.rejects(flashcardService.commitChanges(snapshot,'a',()=>true),/계정이 변경/);
  assert.equal(commits,1);
});

test('readCard maps learned:true to 75 and null familiarity to unrated',async()=>{
  const card=(id,fields)=>({...seed.card,id,setId:'s1',order:0,...fields});
  const snapshots={flashcard_folders:[],flashcard_sets:seed.data().sets,flashcard_cards:[
    card('legacy',{learned:true}),
    card('cleared',{familiarity:null,familiarityAt:null,learned:false}),
    card('scored',{familiarity:40,familiarityAt:7,learned:true}),
  ]};
  const firestore={collection:(_db,name)=>name,query:name=>name,where:()=>{},
    runTransaction: async () => undefined, getDocsFromServer:async name=>({docs:snapshots[name].map(item=>({id:item.id,data:()=>item}))})};
  const h=createHarness({},new Map(),{
    [path.resolve(__dirname,'../src/services/flashcardService.ts')]:null,
    [path.resolve(__dirname,'../src/lib/firebase.ts')]:{db:{},auth:{currentUser:{uid:'a'}},isFirebaseConfigured:true},
    'firebase/firestore':firestore,
  });
  const {flashcardService}=h.load(path.join(h.root,'services/flashcardService.ts'));
  const cards=Object.fromEntries((await flashcardService.fetchAllData('a')).cards.map(item=>[item.id,item]));
  assert.equal(cards.legacy.familiarity,75);
  assert.equal('familiarityAt' in cards.legacy,false);
  assert.equal('familiarity' in cards.cleared,false);
  assert.equal('familiarityAt' in cards.cleared,false);
  assert.equal(cards.scored.familiarity,40);
  assert.equal(cards.scored.familiarityAt,7);
  for(const item of Object.values(cards))assert.equal('learned' in item,false);
});

test('restoring an archived folder clears archivedAt on the server',async()=>{
  const folder={id:'f1',userId:'a',title:'folder',createdAt:1,archivedAt:5};
  const server={flashcard_folders:{f1:folder},flashcard_sets:{},flashcard_cards:{}};
  const firestore={
    collection:(_db,name)=>name,query:name=>name,where:()=>{},doc:(_db,name,id)=>({name,id}),
    runTransaction: async () => undefined, getDocsFromServer:async name=>({docs:Object.values(server[name]).map(item=>({id:item.id,data:()=>item}))}),
    deleteField:()=>DELETE_FIELD,
    // Merge writes keep every server field that is not sent.
    writeBatch:()=>{const writes=[];return{set:(ref,data)=>writes.push([ref,data]),
      commit:async()=>{for(const [ref,data] of writes)server[ref.name][ref.id]={...server[ref.name][ref.id],...data};}};},
  };
  const storage=new Map([['flashcards_account_v1:user:a',
    JSON.stringify({...seed.snapshot(),folders:[folder],sets:[],cards:[]})]]);
  const h=createHarness({},storage,{
    [path.resolve(__dirname,'../src/services/flashcardService.ts')]:null,
    [path.resolve(__dirname,'../src/lib/firebase.ts')]:{db:{},auth:{currentUser:{uid:'a'}},isFirebaseConfigured:true},
    'firebase/firestore':firestore,
  });
  h.navigator.onLine=false;
  h.store.getState().setUser({uid:'a'});
  await h.store.getState().setFolderArchived('f1',false);
  h.navigator.onLine=true;
  await h.store.getState().initCloudSync();
  assert.equal(h.store.getState().syncStatus,'synced');
  assert.equal(server.flashcard_folders.f1.archivedAt,null);
  assert.equal(h.store.getState().folders[0].archivedAt,undefined);
});

test('folder amounts reach the server, and a folder without them never clears them',async()=>{
  const local={id:'f1',userId:'a',title:'folder',createdAt:1};
  const folder={...local,dailyNew:40,dailyReview:'x'};
  const server={flashcard_folders:{f1:folder},flashcard_sets:{},flashcard_cards:{}};
  const firestore={
    collection:(_db,name)=>name,query:name=>name,where:()=>{},doc:(_db,name,id)=>({name,id}),
    runTransaction: async () => undefined, getDocsFromServer:async name=>({docs:Object.values(server[name]).map(item=>({id:item.id,data:()=>item}))}),
    deleteField:()=>DELETE_FIELD,
    // Merge writes keep every server field that is not sent.
    writeBatch:()=>{const writes=[];return{set:(ref,data)=>writes.push([ref,data]),
      commit:async()=>{for(const [ref,data] of writes)server[ref.name][ref.id]={...server[ref.name][ref.id],...data};}};},
  };
  const storage=new Map([['flashcards_account_v1:user:a',
    JSON.stringify({...seed.snapshot(),folders:[local],sets:[],cards:[]})]]);
  const h=createHarness({},storage,{
    [path.resolve(__dirname,'../src/services/flashcardService.ts')]:null,
    [path.resolve(__dirname,'../src/lib/firebase.ts')]:{db:{},auth:{currentUser:{uid:'a'}},isFirebaseConfigured:true},
    'firebase/firestore':firestore,
  });
  h.navigator.onLine=false;
  h.store.getState().setUser({uid:'a'});
  // This device has not read the amounts set elsewhere yet.
  await h.store.getState().updateFolder('f1',{title:'renamed'});
  h.navigator.onLine=true;
  await h.store.getState().initCloudSync();
  assert.equal(server.flashcard_folders.f1.title,'renamed');
  assert.equal(server.flashcard_folders.f1.dailyNew,40);
  const [read]=h.store.getState().folders;
  assert.equal(read.dailyNew,40);
  assert.equal('dailyReview' in read,false);
  await h.store.getState().updateFolder('f1',{dailyNew:0,dailyReview:100});
  await h.store.getState().initCloudSync();
  assert.equal(server.flashcard_folders.f1.dailyNew,0);
  assert.equal(server.flashcard_folders.f1.dailyReview,100);
});
