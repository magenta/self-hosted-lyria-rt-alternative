(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))o(i);new MutationObserver(i=>{for(const r of i)if(r.type==="childList")for(const n of r.addedNodes)n.tagName==="LINK"&&n.rel==="modulepreload"&&o(n)}).observe(document,{childList:!0,subtree:!0});function e(i){const r={};return i.integrity&&(r.integrity=i.integrity),i.referrerPolicy&&(r.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?r.credentials="include":i.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function o(i){if(i.ep)return;i.ep=!0;const r=e(i);fetch(i.href,r)}})();/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const O=globalThis,L=O.ShadowRoot&&(O.ShadyCSS===void 0||O.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,G=Symbol(),J=new WeakMap;let ot=class{constructor(t,e,o){if(this._$cssResult$=!0,o!==G)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=t,this.t=e}get styleSheet(){let t=this.o;const e=this.t;if(L&&t===void 0){const o=e!==void 0&&e.length===1;o&&(t=J.get(e)),t===void 0&&((this.o=t=new CSSStyleSheet).replaceSync(this.cssText),o&&J.set(e,t))}return t}toString(){return this.cssText}};const lt=s=>new ot(typeof s=="string"?s:s+"",void 0,G),ct=(s,...t)=>{const e=s.length===1?s[0]:t.reduce((o,i,r)=>o+(n=>{if(n._$cssResult$===!0)return n.cssText;if(typeof n=="number")return n;throw Error("Value passed to 'css' function must be a 'css' function result: "+n+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(i)+s[r+1],s[0]);return new ot(e,s,G)},dt=(s,t)=>{if(L)s.adoptedStyleSheets=t.map(e=>e instanceof CSSStyleSheet?e:e.styleSheet);else for(const e of t){const o=document.createElement("style"),i=O.litNonce;i!==void 0&&o.setAttribute("nonce",i),o.textContent=e.cssText,s.appendChild(o)}},K=L?s=>s:s=>s instanceof CSSStyleSheet?(t=>{let e="";for(const o of t.cssRules)e+=o.cssText;return lt(e)})(s):s;/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const{is:pt,defineProperty:ut,getOwnPropertyDescriptor:ft,getOwnPropertyNames:mt,getOwnPropertySymbols:yt,getPrototypeOf:gt}=Object,H=globalThis,Z=H.trustedTypes,bt=Z?Z.emptyScript:"",$t=H.reactiveElementPolyfillSupport,E=(s,t)=>s,D={toAttribute(s,t){switch(t){case Boolean:s=s?bt:null;break;case Object:case Array:s=s==null?s:JSON.stringify(s)}return s},fromAttribute(s,t){let e=s;switch(t){case Boolean:e=s!==null;break;case Number:e=s===null?null:Number(s);break;case Object:case Array:try{e=JSON.parse(s)}catch{e=null}}return e}},j=(s,t)=>!pt(s,t),X={attribute:!0,type:String,converter:D,reflect:!1,useDefault:!1,hasChanged:j};Symbol.metadata??=Symbol("metadata"),H.litPropertyMetadata??=new WeakMap;let x=class extends HTMLElement{static addInitializer(t){this._$Ei(),(this.l??=[]).push(t)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(t,e=X){if(e.state&&(e.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(t)&&((e=Object.create(e)).wrapped=!0),this.elementProperties.set(t,e),!e.noAccessor){const o=Symbol(),i=this.getPropertyDescriptor(t,o,e);i!==void 0&&ut(this.prototype,t,i)}}static getPropertyDescriptor(t,e,o){const{get:i,set:r}=ft(this.prototype,t)??{get(){return this[e]},set(n){this[e]=n}};return{get:i,set(n){const h=i?.call(this);r?.call(this,n),this.requestUpdate(t,h,o)},configurable:!0,enumerable:!0}}static getPropertyOptions(t){return this.elementProperties.get(t)??X}static _$Ei(){if(this.hasOwnProperty(E("elementProperties")))return;const t=gt(this);t.finalize(),t.l!==void 0&&(this.l=[...t.l]),this.elementProperties=new Map(t.elementProperties)}static finalize(){if(this.hasOwnProperty(E("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(E("properties"))){const e=this.properties,o=[...mt(e),...yt(e)];for(const i of o)this.createProperty(i,e[i])}const t=this[Symbol.metadata];if(t!==null){const e=litPropertyMetadata.get(t);if(e!==void 0)for(const[o,i]of e)this.elementProperties.set(o,i)}this._$Eh=new Map;for(const[e,o]of this.elementProperties){const i=this._$Eu(e,o);i!==void 0&&this._$Eh.set(i,e)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(t){const e=[];if(Array.isArray(t)){const o=new Set(t.flat(1/0).reverse());for(const i of o)e.unshift(K(i))}else t!==void 0&&e.push(K(t));return e}static _$Eu(t,e){const o=e.attribute;return o===!1?void 0:typeof o=="string"?o:typeof t=="string"?t.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(t=>this.enableUpdating=t),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(t=>t(this))}addController(t){(this._$EO??=new Set).add(t),this.renderRoot!==void 0&&this.isConnected&&t.hostConnected?.()}removeController(t){this._$EO?.delete(t)}_$E_(){const t=new Map,e=this.constructor.elementProperties;for(const o of e.keys())this.hasOwnProperty(o)&&(t.set(o,this[o]),delete this[o]);t.size>0&&(this._$Ep=t)}createRenderRoot(){const t=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return dt(t,this.constructor.elementStyles),t}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(t=>t.hostConnected?.())}enableUpdating(t){}disconnectedCallback(){this._$EO?.forEach(t=>t.hostDisconnected?.())}attributeChangedCallback(t,e,o){this._$AK(t,o)}_$ET(t,e){const o=this.constructor.elementProperties.get(t),i=this.constructor._$Eu(t,o);if(i!==void 0&&o.reflect===!0){const r=(o.converter?.toAttribute!==void 0?o.converter:D).toAttribute(e,o.type);this._$Em=t,r==null?this.removeAttribute(i):this.setAttribute(i,r),this._$Em=null}}_$AK(t,e){const o=this.constructor,i=o._$Eh.get(t);if(i!==void 0&&this._$Em!==i){const r=o.getPropertyOptions(i),n=typeof r.converter=="function"?{fromAttribute:r.converter}:r.converter?.fromAttribute!==void 0?r.converter:D;this._$Em=i,this[i]=n.fromAttribute(e,r.type)??this._$Ej?.get(i)??null,this._$Em=null}}requestUpdate(t,e,o){if(t!==void 0){const i=this.constructor,r=this[t];if(o??=i.getPropertyOptions(t),!((o.hasChanged??j)(r,e)||o.useDefault&&o.reflect&&r===this._$Ej?.get(t)&&!this.hasAttribute(i._$Eu(t,o))))return;this.C(t,e,o)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(t,e,{useDefault:o,reflect:i,wrapped:r},n){o&&!(this._$Ej??=new Map).has(t)&&(this._$Ej.set(t,n??e??this[t]),r!==!0||n!==void 0)||(this._$AL.has(t)||(this.hasUpdated||o||(e=void 0),this._$AL.set(t,e)),i===!0&&this._$Em!==t&&(this._$Eq??=new Set).add(t))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(e){Promise.reject(e)}const t=this.scheduleUpdate();return t!=null&&await t,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(const[i,r]of this._$Ep)this[i]=r;this._$Ep=void 0}const o=this.constructor.elementProperties;if(o.size>0)for(const[i,r]of o){const{wrapped:n}=r,h=this[i];n!==!0||this._$AL.has(i)||h===void 0||this.C(i,void 0,r,h)}}let t=!1;const e=this._$AL;try{t=this.shouldUpdate(e),t?(this.willUpdate(e),this._$EO?.forEach(o=>o.hostUpdate?.()),this.update(e)):this._$EM()}catch(o){throw t=!1,this._$EM(),o}t&&this._$AE(e)}willUpdate(t){}_$AE(t){this._$EO?.forEach(e=>e.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(t)),this.updated(t)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(t){return!0}update(t){this._$Eq&&=this._$Eq.forEach(e=>this._$ET(e,this[e])),this._$EM()}updated(t){}firstUpdated(t){}};x.elementStyles=[],x.shadowRootOptions={mode:"open"},x[E("elementProperties")]=new Map,x[E("finalized")]=new Map,$t?.({ReactiveElement:x}),(H.reactiveElementVersions??=[]).push("2.1.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const F=globalThis,N=F.trustedTypes,Y=N?N.createPolicy("lit-html",{createHTML:s=>s}):void 0,rt="$lit$",b=`lit$${Math.random().toFixed(9).slice(2)}$`,nt="?"+b,St=`<${nt}>`,w=document,P=()=>w.createComment(""),T=s=>s===null||typeof s!="object"&&typeof s!="function",V=Array.isArray,vt=s=>V(s)||typeof s?.[Symbol.iterator]=="function",U=`[ 	
\f\r]`,k=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,Q=/-->/g,tt=/>/g,S=RegExp(`>|${U}(?:([^\\s"'>=/]+)(${U}*=${U}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),et=/'/g,st=/"/g,at=/^(?:script|style|textarea|title)$/i,wt=s=>(t,...e)=>({_$litType$:s,strings:t,values:e}),y=wt(1),A=Symbol.for("lit-noChange"),d=Symbol.for("lit-nothing"),it=new WeakMap,v=w.createTreeWalker(w,129);function ht(s,t){if(!V(s)||!s.hasOwnProperty("raw"))throw Error("invalid template strings array");return Y!==void 0?Y.createHTML(t):t}const xt=(s,t)=>{const e=s.length-1,o=[];let i,r=t===2?"<svg>":t===3?"<math>":"",n=k;for(let h=0;h<e;h++){const a=s[h];let c,p,l=-1,m=0;for(;m<a.length&&(n.lastIndex=m,p=n.exec(a),p!==null);)m=n.lastIndex,n===k?p[1]==="!--"?n=Q:p[1]!==void 0?n=tt:p[2]!==void 0?(at.test(p[2])&&(i=RegExp("</"+p[2],"g")),n=S):p[3]!==void 0&&(n=S):n===S?p[0]===">"?(n=i??k,l=-1):p[1]===void 0?l=-2:(l=n.lastIndex-p[2].length,c=p[1],n=p[3]===void 0?S:p[3]==='"'?st:et):n===st||n===et?n=S:n===Q||n===tt?n=k:(n=S,i=void 0);const g=n===S&&s[h+1].startsWith("/>")?" ":"";r+=n===k?a+St:l>=0?(o.push(c),a.slice(0,l)+rt+a.slice(l)+b+g):a+b+(l===-2?h:g)}return[ht(s,r+(s[e]||"<?>")+(t===2?"</svg>":t===3?"</math>":"")),o]};class M{constructor({strings:t,_$litType$:e},o){let i;this.parts=[];let r=0,n=0;const h=t.length-1,a=this.parts,[c,p]=xt(t,e);if(this.el=M.createElement(c,o),v.currentNode=this.el.content,e===2||e===3){const l=this.el.content.firstChild;l.replaceWith(...l.childNodes)}for(;(i=v.nextNode())!==null&&a.length<h;){if(i.nodeType===1){if(i.hasAttributes())for(const l of i.getAttributeNames())if(l.endsWith(rt)){const m=p[n++],g=i.getAttribute(l).split(b),R=/([.?@])?(.*)/.exec(m);a.push({type:1,index:r,name:R[2],strings:g,ctor:R[1]==="."?_t:R[1]==="?"?kt:R[1]==="@"?Et:B}),i.removeAttribute(l)}else l.startsWith(b)&&(a.push({type:6,index:r}),i.removeAttribute(l));if(at.test(i.tagName)){const l=i.textContent.split(b),m=l.length-1;if(m>0){i.textContent=N?N.emptyScript:"";for(let g=0;g<m;g++)i.append(l[g],P()),v.nextNode(),a.push({type:2,index:++r});i.append(l[m],P())}}}else if(i.nodeType===8)if(i.data===nt)a.push({type:2,index:r});else{let l=-1;for(;(l=i.data.indexOf(b,l+1))!==-1;)a.push({type:7,index:r}),l+=b.length-1}r++}}static createElement(t,e){const o=w.createElement("template");return o.innerHTML=t,o}}function _(s,t,e=s,o){if(t===A)return t;let i=o!==void 0?e._$Co?.[o]:e._$Cl;const r=T(t)?void 0:t._$litDirective$;return i?.constructor!==r&&(i?._$AO?.(!1),r===void 0?i=void 0:(i=new r(s),i._$AT(s,e,o)),o!==void 0?(e._$Co??=[])[o]=i:e._$Cl=i),i!==void 0&&(t=_(s,i._$AS(s,t.values),i,o)),t}class At{constructor(t,e){this._$AV=[],this._$AN=void 0,this._$AD=t,this._$AM=e}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(t){const{el:{content:e},parts:o}=this._$AD,i=(t?.creationScope??w).importNode(e,!0);v.currentNode=i;let r=v.nextNode(),n=0,h=0,a=o[0];for(;a!==void 0;){if(n===a.index){let c;a.type===2?c=new z(r,r.nextSibling,this,t):a.type===1?c=new a.ctor(r,a.name,a.strings,this,t):a.type===6&&(c=new Ct(r,this,t)),this._$AV.push(c),a=o[++h]}n!==a?.index&&(r=v.nextNode(),n++)}return v.currentNode=w,i}p(t){let e=0;for(const o of this._$AV)o!==void 0&&(o.strings!==void 0?(o._$AI(t,o,e),e+=o.strings.length-2):o._$AI(t[e])),e++}}class z{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(t,e,o,i){this.type=2,this._$AH=d,this._$AN=void 0,this._$AA=t,this._$AB=e,this._$AM=o,this.options=i,this._$Cv=i?.isConnected??!0}get parentNode(){let t=this._$AA.parentNode;const e=this._$AM;return e!==void 0&&t?.nodeType===11&&(t=e.parentNode),t}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(t,e=this){t=_(this,t,e),T(t)?t===d||t==null||t===""?(this._$AH!==d&&this._$AR(),this._$AH=d):t!==this._$AH&&t!==A&&this._(t):t._$litType$!==void 0?this.$(t):t.nodeType!==void 0?this.T(t):vt(t)?this.k(t):this._(t)}O(t){return this._$AA.parentNode.insertBefore(t,this._$AB)}T(t){this._$AH!==t&&(this._$AR(),this._$AH=this.O(t))}_(t){this._$AH!==d&&T(this._$AH)?this._$AA.nextSibling.data=t:this.T(w.createTextNode(t)),this._$AH=t}$(t){const{values:e,_$litType$:o}=t,i=typeof o=="number"?this._$AC(t):(o.el===void 0&&(o.el=M.createElement(ht(o.h,o.h[0]),this.options)),o);if(this._$AH?._$AD===i)this._$AH.p(e);else{const r=new At(i,this),n=r.u(this.options);r.p(e),this.T(n),this._$AH=r}}_$AC(t){let e=it.get(t.strings);return e===void 0&&it.set(t.strings,e=new M(t)),e}k(t){V(this._$AH)||(this._$AH=[],this._$AR());const e=this._$AH;let o,i=0;for(const r of t)i===e.length?e.push(o=new z(this.O(P()),this.O(P()),this,this.options)):o=e[i],o._$AI(r),i++;i<e.length&&(this._$AR(o&&o._$AB.nextSibling,i),e.length=i)}_$AR(t=this._$AA.nextSibling,e){for(this._$AP?.(!1,!0,e);t&&t!==this._$AB;){const o=t.nextSibling;t.remove(),t=o}}setConnected(t){this._$AM===void 0&&(this._$Cv=t,this._$AP?.(t))}}class B{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(t,e,o,i,r){this.type=1,this._$AH=d,this._$AN=void 0,this.element=t,this.name=e,this._$AM=i,this.options=r,o.length>2||o[0]!==""||o[1]!==""?(this._$AH=Array(o.length-1).fill(new String),this.strings=o):this._$AH=d}_$AI(t,e=this,o,i){const r=this.strings;let n=!1;if(r===void 0)t=_(this,t,e,0),n=!T(t)||t!==this._$AH&&t!==A,n&&(this._$AH=t);else{const h=t;let a,c;for(t=r[0],a=0;a<r.length-1;a++)c=_(this,h[o+a],e,a),c===A&&(c=this._$AH[a]),n||=!T(c)||c!==this._$AH[a],c===d?t=d:t!==d&&(t+=(c??"")+r[a+1]),this._$AH[a]=c}n&&!i&&this.j(t)}j(t){t===d?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,t??"")}}class _t extends B{constructor(){super(...arguments),this.type=3}j(t){this.element[this.name]=t===d?void 0:t}}class kt extends B{constructor(){super(...arguments),this.type=4}j(t){this.element.toggleAttribute(this.name,!!t&&t!==d)}}class Et extends B{constructor(t,e,o,i,r){super(t,e,o,i,r),this.type=5}_$AI(t,e=this){if((t=_(this,t,e,0)??d)===A)return;const o=this._$AH,i=t===d&&o!==d||t.capture!==o.capture||t.once!==o.once||t.passive!==o.passive,r=t!==d&&(o===d||i);i&&this.element.removeEventListener(this.name,this,o),r&&this.element.addEventListener(this.name,this,t),this._$AH=t}handleEvent(t){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,t):this._$AH.handleEvent(t)}}class Ct{constructor(t,e,o){this.element=t,this.type=6,this._$AN=void 0,this._$AM=e,this.options=o}get _$AU(){return this._$AM._$AU}_$AI(t){_(this,t)}}const Pt=F.litHtmlPolyfillSupport;Pt?.(M,z),(F.litHtmlVersions??=[]).push("3.3.0");const Tt=(s,t,e)=>{const o=e?.renderBefore??t;let i=o._$litPart$;if(i===void 0){const r=e?.renderBefore??null;o._$litPart$=i=new z(t.insertBefore(P(),r),r,void 0,e??{})}return i._$AI(s),i};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const q=globalThis;class C extends x{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){const t=super.createRenderRoot();return this.renderOptions.renderBefore??=t.firstChild,t}update(t){const e=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(t),this._$Do=Tt(e,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return A}}C._$litElement$=!0,C.finalized=!0,q.litElementHydrateSupport?.({LitElement:C});const Mt=q.litElementPolyfillSupport;Mt?.({LitElement:C});(q.litElementVersions??=[]).push("4.2.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const zt=s=>(t,e)=>{e!==void 0?e.addInitializer(()=>{customElements.define(s,t)}):customElements.define(s,t)};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Rt={attribute:!0,type:String,converter:D,reflect:!1,hasChanged:j},Ot=(s=Rt,t,e)=>{const{kind:o,metadata:i}=e;let r=globalThis.litPropertyMetadata.get(i);if(r===void 0&&globalThis.litPropertyMetadata.set(i,r=new Map),o==="setter"&&((s=Object.create(s)).wrapped=!0),r.set(e.name,s),o==="accessor"){const{name:n}=e;return{set(h){const a=t.get.call(this);t.set.call(this,h),this.requestUpdate(n,a,s)},init(h){return h!==void 0&&this.C(n,void 0,s,h),h}}}if(o==="setter"){const{name:n}=e;return function(h){const a=this[n];t.call(this,h),this.requestUpdate(n,a,s)}}throw Error("Unsupported decorator location: "+o)};function Dt(s){return(t,e)=>typeof e=="object"?Ot(s,t,e):((o,i,r)=>{const n=i.hasOwnProperty(r);return i.constructor.createProperty(r,o),n?Object.getOwnPropertyDescriptor(i,r):void 0})(s,t,e)}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function $(s){return Dt({...s,state:!0,attribute:!1})}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Nt=(s,t,e)=>(e.configurable=!0,e.enumerable=!0,Reflect.decorate&&typeof t!="object"&&Object.defineProperty(s,t,e),e);/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function Ht(s,t){return(e,o,i)=>{const r=n=>n.renderRoot?.querySelector(s)??null;return Nt(e,o,{get(){return r(this)}})}}/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */function Bt(s){const t=atob(s),e=t.length,o=new Uint8Array(e);for(let i=0;i<e;i++)o[i]=t.charCodeAt(i);return o}async function Ut(s,t,e,o){const i=t.createBuffer(o,s.length/2/o,e),r=new Int16Array(s.buffer),n=r.length,h=new Float32Array(n);for(let a=0;a<n;a++)h[a]=r[a]/32768;for(let a=0;a<o;a++){const c=h.filter((p,l)=>l%o===a);i.copyToChannel(c,a)}return i}var It=Object.defineProperty,Wt=Object.getOwnPropertyDescriptor,f=(s,t,e,o)=>{for(var i=o>1?void 0:o?Wt(t,e):t,r=s.length-1,n;r>=0;r--)(n=s[r])&&(i=(o?n(t,e,i):n(i))||i);return o&&i&&It(t,e,i),i};const I=["Bossa Nova","Minimal Techno","Drum and Bass","Post Punk","Shoegaze","Funk","Chiptune","Lush Strings","Sparkling Arpeggios","Staccato Rhythms","Punchy Kick","Dubstep","K Pop","Neo Soul","Trip Hop","Thrash","303 Acid Bass","60s Psychedelic Rock","808 Hip Hop Beat","Accordion","Acid Jazz","Afrobeat","Alternative Country","Alto Saxophone","American Folk","Avant-Garde Jazz","Bagpipes","Balalaika Ensemble","Banjo","Baroque","Bass Clarinet","Bassoon","Bengal Baul","Bhangra","Bluegrass","Blues Rock","Bongos","Boomy Bass","Bossa Nova","Bouzouki","Breakbeat","Buchla Synths","Cavaquinho","Cello","Celtic Folk","Chamber Music","Charango","Chillout","Chiptune","Classic Rock","Clavichord","Conga Drums","Congo Drums","Contemporary R&B","Country","Cumbia","Cumbia sonidera","Deep House","Delta Blues","Didgeridoo","Digital Hardcore","Dirty Synths","Disco Funk","Djembe","Doo Wop","Drum & Bass","Drumline","Dubstep","Dulcimer","EBM","EDM","Electro Swing","Erhu","Fiddle","Flamenco Guitar","Funk Drummer","Funk Drums","Funk Metal","G-funk","Gamelan","Garage Rock","Glitch Hop","Glockenspiel","Gregorian Chant","Grime","Guitar","Gypsy Jazz","Hang Drum","Hard Bop Jazz","Hard Rock","Harmonica","Harp","Harpsichord","Heavy Metal","Hurdy-gurdy","Hyperpop","Indian Classical","Indie Electronic","Indie Folk","Indie Pop","Industrial","Industrial Rock","Irish Folk","Jam Band","Jamaican Dub","Jazz Fusion","Jersey Club","K-Pop","Kalimba","Klezmer","Koto","Latin Jazz","LinnDrum","Lo-Fi Hip Hop","Lute","Lyre","Mandolin","Maracas","Marching Band","Mariachi","Marimba","Mbira","Mellotron","Merengue","Metallic Twang","Minimal Techno","Moog Oscillations ","Moombahton","Neo-Soul","New Jack Swing","New Wave","Nightcore","Ocarina","Orchestral Score","Oud","Persian Tar","Piano Ballad","Pipa","Polka","Pop Punk","Post Rock","Post-Punk","Precision Bass","Progressive House","Psytrance","R&B","Ragga Jungle","Ragtime Piano","Ranchera","Reggae","Reggaeton","Renaissance Music","Rhodes Piano","Salsa","Samba","Sarod","Shamisen","Shoegaze","Shredding Guitar","Sitar","Ska","Slide Guitar","Smooth Pianos","Snappy Snare","Soprano Saxophone","Spacey Synths","Steel Drum","Surf Rock","Synth Pads","Synthpop","TR-909 Drum Machine","Tabla","Tango","Techno","Terrible Drummer","Thrash Metal","Trance","Trap Beat","Trip Hop","Trumpet","Tuba","Ukulele","Vaporwave","Vibraphone","Viola Ensemble","Warm Acoustic Guitar","West Coast Hip Hop","Witch house","Woodwinds"],W=["#9900ff","#5200ff","#ff25f6","#2af6de","#ffdd28","#3dffab","#d8ff3e","#d9b2ff","#ff5722","#00bcd4","#4caf50"];function Lt(s=[]){const t=I.filter(e=>!s.includes(e));return t.length===0?I[Math.floor(Math.random()*I.length)]:t[Math.floor(Math.random()*t.length)]}function Gt(s){const t=W.filter(e=>!s.includes(e));return t.length===0?W[Math.floor(Math.random()*W.length)]:t[Math.floor(Math.random()*t.length)]}let u=class extends C{constructor(){super(),this.playbackState="stopped",this.prompts=[],this.level=1,this.score=0,this.gameWon=!1,this.crazyMode=!1,this.sessionReady=!1,this.connectionError=null,this.crazyModeTimer=0,this.ws=null,this.isDisconnected=!1,this.reconnectTimeout=0,this.sampleRate=48e3,this.audioContext=new(window.AudioContext||window.webkitAudioContext)({sampleRate:this.sampleRate}),this.outputNode=this.audioContext.createGain(),this.nextStartTime=0,this.bufferTime=2,this.gridCols=40,this.gridRows=40,this.cellSize=20,this.snake=[],this.direction={x:1,y:0},this.nextDirection={x:1,y:0},this.pellets=[],this.mushroom=null,this.lastTime=0,this.stepAccumulator=0,this.stepInterval=100,this.gameLoopId=0,this.crazyTimeout=0,this.hueShift=0,this.outputNode.connect(this.audioContext.destination),this.handleKeyDown=this.handleKeyDown.bind(this),this.handleResize=this.handleResize.bind(this)}connectedCallback(){super.connectedCallback(),this.isDisconnected=!1,window.addEventListener("keydown",this.handleKeyDown),window.addEventListener("resize",this.handleResize),this.initPrompts(),this.resetGame()}disconnectedCallback(){if(super.disconnectedCallback(),this.isDisconnected=!0,this.reconnectTimeout&&(clearTimeout(this.reconnectTimeout),this.reconnectTimeout=0),this.ws){try{this.ws.close()}catch{}this.ws=null}window.removeEventListener("keydown",this.handleKeyDown),window.removeEventListener("resize",this.handleResize),cancelAnimationFrame(this.gameLoopId)}firstUpdated(){this.handleResize(),requestAnimationFrame(s=>this.gameLoop(s)),this.connectToSession()}handleResize(){if(!this.canvas)return;const s=this.canvas.parentElement;if(!s)return;const t=60,e=Math.min(s.clientWidth-t,s.clientHeight-t);this.canvas.width=e,this.canvas.height=e,this.cellSize=e/this.gridCols}initPrompts(){let s=[],t=[];const e=[],o=Math.min(this.level+1,10);for(let i=0;i<o;i++){const r=Lt(t);t.push(r);const n=Gt(s);s.push(n),e.push({promptId:`p${i}`,color:n,text:r,weight:1/o})}this.prompts=e}resetGame(){this.level=1,this.score=0,this.gameWon=!1,this.initPrompts(),this.resetSnakeAndGrid()}resetSnakeAndGrid(){const s={x:Math.floor(this.gridCols/2),y:Math.floor(this.gridRows/2)};this.snake=[{pos:{x:s.x,y:s.y},color:"#fff"},{pos:{x:s.x-1,y:s.y},color:"#fff"},{pos:{x:s.x-2,y:s.y},color:"#fff"}],this.direction={x:1,y:0},this.nextDirection={x:1,y:0},this.pellets=[],this.prompts.forEach(t=>{for(let e=0;e<5;e++)this.spawnPellet(t.promptId)}),this.mushroom=null}getRandomEmptyPosition(){let s,t=!1,e=0;for(;!t&&e<100;){s={x:Math.floor(Math.random()*(this.gridCols-2))+1,y:Math.floor(Math.random()*(this.gridRows-2))+1};const o=this.snake.some(n=>n.pos.x===s.x&&n.pos.y===s.y),i=this.pellets.some(n=>n.x===s.x&&n.y===s.y),r=this.mushroom?.x===s.x&&this.mushroom?.y===s.y;!o&&!i&&!r&&(t=!0),e++}return s||{x:0,y:0}}spawnPellet(s){const t=this.getRandomEmptyPosition();this.pellets.push({...t,promptId:s})}spawnMushroom(){this.mushroom=this.getRandomEmptyPosition()}handleTogglePause(){this.playbackState==="playing"?(this.playbackState="paused",this.audioContext.suspend(),this.sendWsMessage({type:"pause"})):this.playbackState==="paused"&&(this.playbackState="playing",this.audioContext.resume(),this.sendWsMessage({type:"play"}))}handleKeyDown(s){switch(s.key){case"ArrowUp":case"w":case"W":this.direction.y===0&&(this.nextDirection={x:0,y:-1});break;case"ArrowDown":case"s":case"S":this.direction.y===0&&(this.nextDirection={x:0,y:1});break;case"ArrowLeft":case"a":case"A":this.direction.x===0&&(this.nextDirection={x:-1,y:0});break;case"ArrowRight":case"d":case"D":this.direction.x===0&&(this.nextDirection={x:1,y:0});break}}gameLoop(s){const t=s-this.lastTime;this.lastTime=s,(this.playbackState==="playing"||this.playbackState==="loading")&&(this.stepAccumulator+=t,this.stepAccumulator>=this.stepInterval&&(this.stepAccumulator-=this.stepInterval,this.updateGame())),this.drawGame(t),this.gameLoopId=requestAnimationFrame(e=>this.gameLoop(e))}updateGame(){this.direction=this.nextDirection;const s=this.snake[0],t={x:s.pos.x+this.direction.x,y:s.pos.y+this.direction.y};if(t.x<0&&(t.x=this.gridCols-1),t.x>=this.gridCols&&(t.x=0),t.y<0&&(t.y=this.gridRows-1),t.y>=this.gridRows&&(t.y=0),this.snake.some(i=>i.pos.x===t.x&&i.pos.y===t.y)){this.playbackState="stopped",this.stopAudio();return}let e=this.pellets.findIndex(i=>i.x===t.x&&i.y===t.y),o=!1;if(this.mushroom&&this.mushroom.x===t.x&&this.mushroom.y===t.y&&(o=!0,this.mushroom=null),o)if(this.score+=500*this.level,this.level>=9){this.gameWon=!0,this.playbackState="stopped",this.stopAudio();return}else this.level++,this.triggerCrazyMode(),this.snake.unshift({pos:t,color:"#FFF"});else if(e>=0){const i=this.pellets[e],r=this.prompts.findIndex(n=>n.promptId===i.promptId);if(r>=0){const n=this.prompts[r].color;this.increaseWeight(i.promptId),this.sendWeights();let h=this.crazyMode?5:1;this.score+=Math.round(10*this.level*h),this.snake.unshift({pos:t,color:n}),this.pellets.splice(e,1),this.spawnPellet(i.promptId)}}else this.snake.unshift({pos:t,color:s.color}),this.snake.pop()}increaseWeight(s){const e=this.prompts.find(h=>h.promptId===s);if(!e)return;let o=Math.min(.1,1-e.weight);if(o<=0)return;e.weight+=o;const i=this.prompts.filter(h=>h.promptId!==s&&h.weight>0);let r=i.reduce((h,a)=>h+a.weight,0);r>0&&i.forEach(h=>{const a=o*(h.weight/r);h.weight=Math.max(0,h.weight-a)});const n=this.prompts.reduce((h,a)=>h+a.weight,0);n>0&&this.prompts.forEach(h=>h.weight/=n),this.requestUpdate(),e.weight>=.999&&!this.mushroom&&(e.weight=1,this.prompts.forEach(h=>{h.promptId!==s&&(h.weight=0)}),this.spawnMushroom())}triggerCrazyMode(){this.crazyMode=!0,this.crazyModeTimer=0,this.pellets=[],this.mushroom=null,this.initPrompts(),this.sendWeights(),this.prompts.forEach(s=>{for(let t=0;t<5;t++)this.spawnPellet(s.promptId)}),this.stepInterval=50}drawGame(s){if(!this.canvas)return;const t=this.canvas.getContext("2d");if(!t)return;t.fillStyle="rgba(17, 17, 17, 0.4)",t.fillRect(0,0,this.canvas.width,this.canvas.height);let e=1;if(this.crazyMode){this.crazyModeTimer+=s;let r=2;this.style.setProperty("--crazy-shake-state","running"),this.hueShift=(this.hueShift+s*r)%360,this.crazyModeTimer>=5e3&&(this.crazyMode=!1,this.stepInterval=100,this.crazyModeTimer=0,this.style.setProperty("--crazy-shake-state","paused"),this.style.setProperty("--prompts-opacity","1"))}const o=(this.canvas.width-this.gridCols*this.cellSize)/2,i=(this.canvas.height-this.gridRows*this.cellSize)/2;t.save(),t.translate(o,i),t.strokeStyle="#222",t.lineWidth=1;for(let r=0;r<=this.gridCols;r++)t.beginPath(),t.moveTo(r*this.cellSize,0),t.lineTo(r*this.cellSize,this.gridRows*this.cellSize),t.stroke();for(let r=0;r<=this.gridRows;r++)t.beginPath(),t.moveTo(0,r*this.cellSize),t.lineTo(this.gridCols*this.cellSize,r*this.cellSize),t.stroke();if(this.mushroom){const r=this.mushroom.x*this.cellSize+this.cellSize/2,n=this.mushroom.y*this.cellSize+this.cellSize/2,h=Date.now(),a=1+.2*Math.sin(h/150),c=15+10*Math.sin(h/150);t.save(),t.translate(r,n),t.shadowColor=`hsl(${h/10%360}, 100%, 70%)`,t.shadowBlur=c,this.crazyMode&&t.rotate(this.hueShift*Math.PI/180),t.scale(a,a),t.font=`${this.cellSize}px sans-serif`,t.textAlign="center",t.textBaseline="middle",t.fillText("🍄",0,0),t.restore()}for(const r of this.pellets){const n=this.prompts.find(h=>h.promptId===r.promptId);if(n){t.fillStyle=n.color,t.globalAlpha=e;const h=r.x*this.cellSize+this.cellSize/2,a=r.y*this.cellSize+this.cellSize/2;t.beginPath(),t.arc(h,a,this.cellSize/2-4,0,Math.PI*2),t.fill(),t.globalAlpha=1}}for(let r=0;r<this.snake.length;r++){const n=this.snake[r];this.crazyMode?t.fillStyle=`hsl(${(this.hueShift+r*10)%360}, 100%, 50%)`:t.fillStyle=n.color,t.fillRect(n.pos.x*this.cellSize+1,n.pos.y*this.cellSize+1,this.cellSize-2,this.cellSize-2)}t.restore()}sendWsMessage(s){this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send(JSON.stringify(s))}async sendMusicConfig(s,t){if(!(!this.ws||this.ws.readyState!==WebSocket.OPEN))try{const e={guidance:6};s!==void 0&&(e.temperature=s),t!==void 0&&(e.topK=t),this.sendWsMessage({type:"setMusicGenerationConfig",musicGenerationConfig:e})}catch(e){console.error(e)}}async connectToSession(){if(this.ws&&(this.ws.readyState===WebSocket.OPEN||this.ws.readyState===WebSocket.CONNECTING))return;const s=setTimeout(()=>{this.sessionReady||(this.connectionError="Connection timed out. Please refresh or check your internet.",console.error(this.connectionError))},15e3);try{const t=window.location.protocol==="https:"?"wss:":"ws:",e=new WebSocket(`${t}//${window.location.host}/ws/music`);this.ws=e,e.onmessage=async o=>{try{const i=JSON.parse(o.data);if(i.type==="setupComplete")console.log("Setup complete!"),clearTimeout(s),this.sessionReady=!0,this.connectionError=null;else if(i.type==="audioChunk"&&i.data){if(this.playbackState==="paused"||this.playbackState==="stopped")return;const r=await Ut(Bt(i.data),this.audioContext,48e3,2),n=this.audioContext.createBufferSource();if(n.buffer=r,n.connect(this.outputNode),this.nextStartTime===0&&(console.log("First audio chunk received, buffering..."),this.nextStartTime=this.audioContext.currentTime+this.bufferTime,setTimeout(()=>{console.log("Buffer time elapsed, starting playback..."),this.playbackState==="loading"&&(this.playbackState="playing")},this.bufferTime*1e3)),this.nextStartTime<this.audioContext.currentTime){console.log("under run"),this.playbackState="loading",this.nextStartTime=0;return}n.start(this.nextStartTime),this.nextStartTime+=r.duration}else i.type==="error"?(console.log("Error occurred:",i.message),clearTimeout(s),this.connectionError=i.message||"Session Error",this.stopAudio()):i.type==="close"&&(console.log("Connection closed."),clearTimeout(s),this.sessionReady=!1,this.stopAudio())}catch(i){console.error("Error handling server message:",i)}},e.onerror=()=>{console.log("Error occurred on WebSocket connection."),clearTimeout(s),this.connectionError||(this.connectionError="Session Error"),this.stopAudio()},e.onclose=()=>{console.log("Connection closed."),clearTimeout(s),this.ws=null,this.sessionReady=!1,this.playbackState!=="stopped"&&this.stopAudio(),!this.isDisconnected&&!this.connectionError&&(this.reconnectTimeout=window.setTimeout(()=>{this.connectToSession()},2e3))}}catch(t){console.error("Connection failed",t),clearTimeout(s),this.connectionError=t.message||String(t),this.stopAudio()}}async sendWeights(){if(!this.ws||this.ws.readyState!==WebSocket.OPEN)return;const s=this.prompts.map(t=>({text:t.text,weight:t.weight}));try{this.sendWsMessage({type:"setWeightedPrompts",weightedPrompts:s})}catch(t){console.error(t)}}async handleStart(){this.audioContext||(this.audioContext=new(window.AudioContext||window.webkitAudioContext)({sampleRate:48e3}),this.outputNode=this.audioContext.createGain(),this.outputNode.connect(this.audioContext.destination)),this.outputNode.gain.cancelScheduledValues(this.audioContext.currentTime),this.outputNode.gain.setValueAtTime(1,this.audioContext.currentTime),await this.audioContext.resume(),this.resetGame(),this.sessionReady&&this.ws&&this.ws.readyState===WebSocket.OPEN&&(this.sendMusicConfig(),await this.sendWeights(),this.playbackState="loading",this.sendWsMessage({type:"play"}))}stopAudio(){this.playbackState="stopped";const s=this.audioContext.currentTime;this.outputNode.gain.cancelScheduledValues(s),this.outputNode.gain.setValueAtTime(this.outputNode.gain.value,s),this.outputNode.gain.linearRampToValueAtTime(0,s+2),setTimeout(()=>{this.playbackState==="stopped"&&this.sendWsMessage({type:"stop"})},2e3),this.nextStartTime=0}render(){return this.crazyMode,y`
      <div class="game-container ${this.crazyMode?"crazy-mode-active":""}">
        <div class="sidebar">
          <div class="score-board">
            <h2>Score: ${this.score}</h2>
            <h3>Level: ${this.level}</h3>
          </div>

          <div class="prompt-bar-container">
            ${this.prompts.map(s=>y`
              <div class="prompt-item">
                <div class="prompt-text">${s.text} - ${(s.weight*100).toFixed(0)}%</div>
                <div class="prompt-bar-bg">
                  <div class="prompt-bar-fill" style="background: ${s.color}; width: ${s.weight*100}%"></div>
                </div>
              </div>
            `)}
          </div>

          <div class="controls" style="margin-top: 20px;">
            ${this.playbackState==="playing"||this.playbackState==="paused"?y`
              <button style="background: white; color: black; border: none; border-radius: 4px; padding: 10px 20px; cursor: pointer; font-weight: bold; width: 100%; font-size: 16px;" @click=${this.handleTogglePause}>
                ${this.playbackState==="paused"?"Play":"Pause"}
              </button>
            `:""}
            ${this.playbackState==="playing"?y`
              <div style="color: #888; font-size: 14px; margin-top: 20px; text-align: center;">WASD or Arrows to move</div>
            `:""}
          </div>
        </div>

        <div class="main-area">
          <canvas></canvas>
          <div class="crazy-overlay"></div>

          ${this.playbackState==="stopped"?y`
            <div class="start-overlay">
              ${this.gameWon?y`
                 <h1 style="color: #3dffab; font-size: 48px;">You Win!</h1>
                 <p>Congratulations, you reached the final level!</p>
                 <h2>Final Score: ${this.score}</h2>
              `:y`
                 <h1>Lyria Snake</h1>
                 <p>Steer the music by eating colored pellets representing different genres.</p>
                 <p>Reach 100% of a genre, to unlock the magic 🍄, eat it to level up!</p>
                 <p>Higher level, more genres, more points!</p>
              `}
              <button class="play-btn" ?disabled=${!this.sessionReady} @click=${this.handleStart}>
                ${!this.sessionReady&&!this.connectionError?"Loading...":this.gameWon?"Play Again":"Start Playing"}
              </button>
              ${this.connectionError?y`<p style="color: red; margin-top: 10px;">Connection Error: ${this.connectionError}</p>`:""}
            </div>
          `:""}
          
          ${this.playbackState==="loading"?y`
            <div class="start-overlay" style="background: rgba(0,0,0,0.5);">
              <h2>Buffering audio...</h2>
            </div>
          `:""}
        </div>
      </div>
    `}};u.styles=ct`
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      background: #111;
      overflow: hidden;
      font-family: 'Google Sans', sans-serif;
    }
    
    .game-container {
      display: flex;
      width: 100vw;
      height: 100vh;
      background: #0d0d0d;
    }

    .sidebar {
      width: 320px;
      background: #1a1a1a;
      border-right: 1px solid #333;
      padding: 30px;
      display: flex;
      flex-direction: column;
      z-index: 10;
      color: white;
      box-shadow: 5px 0 15px rgba(0,0,0,0.5);
      flex-shrink: 0;
    }

    .main-area {
      flex: 1;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    .score-board {
      margin-bottom: 30px;
    }

    .score-board h2 {
      margin: 0 0 10px 0;
      font-size: 32px;
      color: #3dffab;
    }

    .score-board h3 {
      margin: 0;
      font-size: 24px;
      color: #ccc;
    }

    .prompt-bar-container {
      background: rgba(0, 0, 0, 0.2);
      border-radius: 8px;
      padding: 15px;
      flex: 1;
      overflow-y: auto;
      opacity: var(--prompts-opacity, 1);
    }

    .prompt-item {
      margin-bottom: 10px;
    }

    .prompt-text {
      color: white;
      font-size: 14px;
      margin-bottom: 4px;
      text-shadow: 1px 1px 2px black;
      font-weight: bold;
    }

    .prompt-bar-bg {
      height: 12px;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 6px;
      overflow: hidden;
    }

    .prompt-bar-fill {
      height: 100%;
      border-radius: 6px;
      transition: width 0.3s ease-out;
    }

    .start-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0,0,0,0.85);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 100;
      color: white;
      text-align: center;
      padding: 40px;
    }

    .start-overlay p {
      max-width: 600px;
      font-size: 18px;
      line-height: 1.5;
    }

    .crazy-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 50;
      mix-blend-mode: screen;
      opacity: 0;
      transition: opacity 0.5s;
    }

    .crazy-mode-active .crazy-overlay {
      opacity: 0.5;
      animation: colorShift 2s linear infinite;
      filter: grayscale(var(--crazy-desat, 0%));
    }
    
    @keyframes colorShift {
      0% { background: rgba(255, 0, 0, 0.5); }
      33% { background: rgba(0, 255, 0, 0.5); }
      66% { background: rgba(0, 0, 255, 0.5); }
      100% { background: rgba(255, 0, 0, 0.5); }
    }

    .crazy-mode-active canvas {
      animation: psychoShake 0.1s infinite alternate;
      filter: hue-rotate(90deg) contrast(1.5) saturate(2) grayscale(var(--crazy-desat, 0%));
      animation-play-state: var(--crazy-shake-state, paused);
    }
    
    @keyframes psychoShake {
      0% { transform: translate(0, 0); }
      100% { transform: translate(4px, -4px); }
    }

    button.play-btn {
      background: #5200ff;
      color: white;
      border: none;
      border-radius: 20px;
      padding: 10px 30px;
      font-size: 24px;
      cursor: pointer;
      font-family: 'Google Sans', sans-serif;
      margin-top: 20px;
      transition: transform 0.2s;
    }

    button.play-btn:hover:not(:disabled) {
      transform: scale(1.05);
    }
    
    button.play-btn:disabled {
      background: #555;
      cursor: not-allowed;
      opacity: 0.7;
    }

    canvas {
      display: block;
      background: rgba(17, 17, 17, 0.8);
      box-shadow: 0 0 20px rgba(0,0,0,0.8);
      border: 1px solid #333;
      border-radius: 4px;
    }
  `;f([Ht("canvas")],u.prototype,"canvas",2);f([$()],u.prototype,"playbackState",2);f([$()],u.prototype,"prompts",2);f([$()],u.prototype,"level",2);f([$()],u.prototype,"score",2);f([$()],u.prototype,"gameWon",2);f([$()],u.prototype,"crazyMode",2);f([$()],u.prototype,"sessionReady",2);f([$()],u.prototype,"connectionError",2);u=f([zt("snake-game")],u);function jt(s){const t=document.createElement("snake-game");s.appendChild(t)}jt(document.body);
