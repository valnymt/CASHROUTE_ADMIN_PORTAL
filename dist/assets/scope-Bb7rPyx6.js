function i(n,c){if(!n||n.role==="Super Admin")return null;const r=n.branchId?c.find(d=>d.id===n.branchId):void 0;return(r==null?void 0:r.type)==="Branch"?r.id:null}export{i as b};
