export const plan={
 medium:'mg',mode:'autonomous',complexity:'simple',complexityReason:'Reversible low-cost test; one meaningful approach.',
 intent:'Explain organizing papers using object interaction',constraints:'Locked facts and silence; artificial test only',
 scriptBasis:'Synthetic test brief: papers become an ordered stack',sourceFiles:[],
 paths:[{id:'object',expression:'Paper objects move into an ordered stack to express organization',tradeoff:'Simple symbolic visual with low cost'}],
 selected:'object',selectionReason:'Concrete action represents the meaning, no redundant slides',
 artDirection:'Physical paper forms, legible silhouettes, neutral light',soundDirection:'Silent in this mechanical fixture',
 segments:[{id:'s1',purpose:'Set up visual mess',continuity:'Same paper shapes into next section'},{id:'s2',purpose:'Resolve visual mess',continuity:'Retain paper identity and settle'}],
 risks:[{id:'visual',segment:'s1',kind:'frame',question:'Can core visual relationship be inspected?'}]
};
export const evidence=(path='probe.png',segment='s1',riskIds=['visual'])=>({items:[{path,kind:'frame',segment,riskIds,coverage:'Representative synthetic frame',observed:'File structure only, not visual perception',limitations:'Mechanical fixture only; no video/audio or art review'}]});
export const ready={decision:'ready',findings:'Mechanical test only; no artistic claim',verified:'File metadata and test fixture protocol',unverified:'Visual quality, dynamic and audible experience',issues:[],resolvedIssueIds:[]};
export const revise={decision:'revise',findings:'Synthetic issue to exercise bounded repair',verified:'Mechanical test scenario',unverified:'No visual/audible evaluation',issues:[{id:'issue1',segment:'s1',symptom:'Synthetic issue',recommendation:'Repair only affected segment'}],resolvedIssueIds:[]};
export const complex={...plan,complexity:'complex',complexityReason:'Comparison required in synthetic integration',paths:[...plan.paths,{id:'contrast',expression:'Before/after physical desk scene contrasts disorder and order',tradeoff:'More assets and continuity work'}]};
