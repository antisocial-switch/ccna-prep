import { ITN_LABS } from './itn.js';
import { OSPF_LABS } from './ospf.js';
import { ACL_LABS } from './acl.js';
import { NAT_LABS } from './nat.js';
import { SWITCH_LABS } from './switching.js';
import { TS_LABS } from './troubleshoot.js';

export const LABS = [...ITN_LABS, ...OSPF_LABS, ...ACL_LABS, ...NAT_LABS, ...SWITCH_LABS, ...TS_LABS];
export const labById = id => LABS.find(l => l.id === id);
