import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorizeLink,issueSession,authorizeSession,SESSION_SECONDS} from '../lib/stats-access.js';
const key='ab'.repeat(32),other='cd'.repeat(32),now=Date.UTC(2026,11,18);
test('only the 256-bit private link grants access',()=>{assert.equal(authorizeLink(key,key),true);assert.equal(authorizeLink(other,key),false);assert.equal(authorizeLink('short',key),false);assert.equal(authorizeLink(key,null),false);});
test('signed stats sessions expire and fail after secret rotation or tampering',()=>{const session=issueSession(key,now);assert.equal(authorizeSession(session,key,now),true);assert.equal(authorizeSession(session,other,now),false);assert.equal(authorizeSession(session,key,now+SESSION_SECONDS*1000),false);assert.equal(authorizeSession(session.slice(0,-1)+(session.endsWith('a')?'b':'a'),key,now),false);assert.equal(authorizeSession(undefined,key,now),false);});
