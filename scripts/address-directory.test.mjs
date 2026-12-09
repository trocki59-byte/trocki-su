import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../worker/cerkezkoy-map.json' with {type:'json'};
import {streetDirectory, mergeAddress} from './address-directory.mjs';
const square=(x)=>[[0,x],[1,x],[1,x+1],[0,x+1],[0,x]];
test('streets belong to the selected neighborhood and duplicates are removed',()=>{
 const fixture={neighborhoods:[['A',[square(0)]],['B',[square(1)]]],roads:[['Bir Sokak',[[.2,.2],[.3,.3]]],['Bir Sokak',[[.21,.22],[.31,.35]]],['İki Sokak',[[.5,1.2],[.5,1.8]]]]};
 assert.deepEqual(streetDirectory(fixture),{A:['Bir Sokak'],B:['İki Sokak']});
 const directory=streetDirectory(map);
 assert.equal(Object.keys(directory).length,12);
 assert.ok(directory['Bağlık Mahallesi'].length>10);
 assert.ok(directory['Veliköy Mahallesi'].length>10);
 assert.notDeepEqual(directory['Bağlık Mahallesi'],directory['Veliköy Mahallesi']);
});
test('the generated part is replaced without losing building details',()=>{
 assert.equal(mergeAddress('Bina 12, daire 3','', 'Bağlık Mahallesi, Bir Sokak'), 'Bağlık Mahallesi, Bir Sokak, Bina 12, daire 3');
 assert.equal(mergeAddress('Bağlık Mahallesi, Bir Sokak, Bina 12, daire 3','Bağlık Mahallesi, Bir Sokak','Veliköy Mahallesi, İki Sokak'), 'Veliköy Mahallesi, İki Sokak, Bina 12, daire 3');
 assert.equal(mergeAddress('Bağlık Mahallesi, Bir Sokak, Bina 12','', 'Bağlık Mahallesi, Bir Sokak'), 'Bağlık Mahallesi, Bir Sokak, Bina 12');
});
