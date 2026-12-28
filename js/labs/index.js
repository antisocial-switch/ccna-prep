import { ITN_LABS } from './itn.js';
import { OSPF_LABS } from './ospf.js';
import { ACL_LABS } from './acl.js';
import { NAT_LABS } from './nat.js';
import { SWITCH_LABS } from './switching.js';
import { TS_LABS } from './troubleshoot.js';
import { ENCOR_SWITCH_LABS } from './encor-switching.js';
import { ENCOR_ROUTING_LABS } from './encor-routing.js';
import { ENCOR_SERVICE_LABS } from './encor-services.js';
import { ENCOR_GUIDES as GUIDES } from './encor-guides.js';

// Two tracks: the CCNA 200-301 labs and the CCNP ENCOR 350-401 labs (each lab says which with `track`)
export const CCNA_LABS = [...ITN_LABS, ...OSPF_LABS, ...ACL_LABS, ...NAT_LABS, ...SWITCH_LABS, ...TS_LABS].map(l => ({ track: 'ccna', ...l }));
export const ENCOR_LABS = [...ENCOR_SWITCH_LABS, ...ENCOR_ROUTING_LABS, ...ENCOR_SERVICE_LABS].map(l => ({ ...l, track: 'encor' }));
export const LABS = [...CCNA_LABS, ...ENCOR_LABS];
export const labById = id => LABS.find(l => l.id === id);
export const TRACKS = [{ id: 'ccna', name: 'CCNA', full: 'CCNA 200-301' }, { id: 'encor', name: 'CCNP ENCOR', full: 'CCNP Enterprise Core 350-401' }];
export const ENCOR_GUIDES = GUIDES;
export const guideById = id => GUIDES.find(g => g.id === id);
