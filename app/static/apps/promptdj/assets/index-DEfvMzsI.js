(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const o of document.querySelectorAll('link[rel="modulepreload"]'))i(o);new MutationObserver(o=>{for(const n of o)if(n.type==="childList")for(const r of n.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&i(r)}).observe(document,{childList:!0,subtree:!0});function e(o){const n={};return o.integrity&&(n.integrity=o.integrity),o.referrerPolicy&&(n.referrerPolicy=o.referrerPolicy),o.crossOrigin==="use-credentials"?n.credentials="include":o.crossOrigin==="anonymous"?n.credentials="omit":n.credentials="same-origin",n}function i(o){if(o.ep)return;o.ep=!0;const n=e(o);fetch(o.href,n)}})();/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const G=globalThis,et=G.ShadowRoot&&(G.ShadyCSS===void 0||G.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,st=Symbol(),lt=new WeakMap;let At=class{constructor(t,e,i){if(this._$cssResult$=!0,i!==st)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=t,this.t=e}get styleSheet(){let t=this.o;const e=this.t;if(et&&t===void 0){const i=e!==void 0&&e.length===1;i&&(t=lt.get(e)),t===void 0&&((this.o=t=new CSSStyleSheet).replaceSync(this.cssText),i&&lt.set(e,t))}return t}toString(){return this.cssText}};const Bt=s=>new At(typeof s=="string"?s:s+"",void 0,st),P=(s,...t)=>{const e=s.length===1?s[0]:t.reduce((i,o,n)=>i+(r=>{if(r._$cssResult$===!0)return r.cssText;if(typeof r=="number")return r;throw Error("Value passed to 'css' function must be a 'css' function result: "+r+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(o)+s[n+1],s[0]);return new At(e,s,st)},Ut=(s,t)=>{if(et)s.adoptedStyleSheets=t.map(e=>e instanceof CSSStyleSheet?e:e.styleSheet);else for(const e of t){const i=document.createElement("style"),o=G.litNonce;o!==void 0&&i.setAttribute("nonce",o),i.textContent=e.cssText,s.appendChild(i)}},ct=et?s=>s:s=>s instanceof CSSStyleSheet?(t=>{let e="";for(const i of t.cssRules)e+=i.cssText;return Bt(e)})(s):s;/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const{is:Lt,defineProperty:jt,getOwnPropertyDescriptor:Ht,getOwnPropertyNames:zt,getOwnPropertySymbols:Ft,getPrototypeOf:Vt}=Object,Y=globalThis,ht=Y.trustedTypes,Gt=ht?ht.emptyScript:"",Wt=Y.reactiveElementPolyfillSupport,B=(s,t)=>s,W={toAttribute(s,t){switch(t){case Boolean:s=s?Gt:null;break;case Object:case Array:s=s==null?s:JSON.stringify(s)}return s},fromAttribute(s,t){let e=s;switch(t){case Boolean:e=s!==null;break;case Number:e=s===null?null:Number(s);break;case Object:case Array:try{e=JSON.parse(s)}catch{e=null}}return e}},it=(s,t)=>!Lt(s,t),dt={attribute:!0,type:String,converter:W,reflect:!1,useDefault:!1,hasChanged:it};Symbol.metadata??=Symbol("metadata"),Y.litPropertyMetadata??=new WeakMap;let T=class extends HTMLElement{static addInitializer(t){this._$Ei(),(this.l??=[]).push(t)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(t,e=dt){if(e.state&&(e.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(t)&&((e=Object.create(e)).wrapped=!0),this.elementProperties.set(t,e),!e.noAccessor){const i=Symbol(),o=this.getPropertyDescriptor(t,i,e);o!==void 0&&jt(this.prototype,t,o)}}static getPropertyDescriptor(t,e,i){const{get:o,set:n}=Ht(this.prototype,t)??{get(){return this[e]},set(r){this[e]=r}};return{get:o,set(r){const c=o?.call(this);n?.call(this,r),this.requestUpdate(t,c,i)},configurable:!0,enumerable:!0}}static getPropertyOptions(t){return this.elementProperties.get(t)??dt}static _$Ei(){if(this.hasOwnProperty(B("elementProperties")))return;const t=Vt(this);t.finalize(),t.l!==void 0&&(this.l=[...t.l]),this.elementProperties=new Map(t.elementProperties)}static finalize(){if(this.hasOwnProperty(B("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(B("properties"))){const e=this.properties,i=[...zt(e),...Ft(e)];for(const o of i)this.createProperty(o,e[o])}const t=this[Symbol.metadata];if(t!==null){const e=litPropertyMetadata.get(t);if(e!==void 0)for(const[i,o]of e)this.elementProperties.set(i,o)}this._$Eh=new Map;for(const[e,i]of this.elementProperties){const o=this._$Eu(e,i);o!==void 0&&this._$Eh.set(o,e)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(t){const e=[];if(Array.isArray(t)){const i=new Set(t.flat(1/0).reverse());for(const o of i)e.unshift(ct(o))}else t!==void 0&&e.push(ct(t));return e}static _$Eu(t,e){const i=e.attribute;return i===!1?void 0:typeof i=="string"?i:typeof t=="string"?t.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(t=>this.enableUpdating=t),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(t=>t(this))}addController(t){(this._$EO??=new Set).add(t),this.renderRoot!==void 0&&this.isConnected&&t.hostConnected?.()}removeController(t){this._$EO?.delete(t)}_$E_(){const t=new Map,e=this.constructor.elementProperties;for(const i of e.keys())this.hasOwnProperty(i)&&(t.set(i,this[i]),delete this[i]);t.size>0&&(this._$Ep=t)}createRenderRoot(){const t=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return Ut(t,this.constructor.elementStyles),t}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(t=>t.hostConnected?.())}enableUpdating(t){}disconnectedCallback(){this._$EO?.forEach(t=>t.hostDisconnected?.())}attributeChangedCallback(t,e,i){this._$AK(t,i)}_$ET(t,e){const i=this.constructor.elementProperties.get(t),o=this.constructor._$Eu(t,i);if(o!==void 0&&i.reflect===!0){const n=(i.converter?.toAttribute!==void 0?i.converter:W).toAttribute(e,i.type);this._$Em=t,n==null?this.removeAttribute(o):this.setAttribute(o,n),this._$Em=null}}_$AK(t,e){const i=this.constructor,o=i._$Eh.get(t);if(o!==void 0&&this._$Em!==o){const n=i.getPropertyOptions(o),r=typeof n.converter=="function"?{fromAttribute:n.converter}:n.converter?.fromAttribute!==void 0?n.converter:W;this._$Em=o,this[o]=r.fromAttribute(e,n.type)??this._$Ej?.get(o)??null,this._$Em=null}}requestUpdate(t,e,i){if(t!==void 0){const o=this.constructor,n=this[t];if(i??=o.getPropertyOptions(t),!((i.hasChanged??it)(n,e)||i.useDefault&&i.reflect&&n===this._$Ej?.get(t)&&!this.hasAttribute(o._$Eu(t,i))))return;this.C(t,e,i)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(t,e,{useDefault:i,reflect:o,wrapped:n},r){i&&!(this._$Ej??=new Map).has(t)&&(this._$Ej.set(t,r??e??this[t]),n!==!0||r!==void 0)||(this._$AL.has(t)||(this.hasUpdated||i||(e=void 0),this._$AL.set(t,e)),o===!0&&this._$Em!==t&&(this._$Eq??=new Set).add(t))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(e){Promise.reject(e)}const t=this.scheduleUpdate();return t!=null&&await t,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(const[o,n]of this._$Ep)this[o]=n;this._$Ep=void 0}const i=this.constructor.elementProperties;if(i.size>0)for(const[o,n]of i){const{wrapped:r}=n,c=this[o];r!==!0||this._$AL.has(o)||c===void 0||this.C(o,void 0,n,c)}}let t=!1;const e=this._$AL;try{t=this.shouldUpdate(e),t?(this.willUpdate(e),this._$EO?.forEach(i=>i.hostUpdate?.()),this.update(e)):this._$EM()}catch(i){throw t=!1,this._$EM(),i}t&&this._$AE(e)}willUpdate(t){}_$AE(t){this._$EO?.forEach(e=>e.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(t)),this.updated(t)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(t){return!0}update(t){this._$Eq&&=this._$Eq.forEach(e=>this._$ET(e,this[e])),this._$EM()}updated(t){}firstUpdated(t){}};T.elementStyles=[],T.shadowRootOptions={mode:"open"},T[B("elementProperties")]=new Map,T[B("finalized")]=new Map,Wt?.({ReactiveElement:T}),(Y.reactiveElementVersions??=[]).push("2.1.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const ot=globalThis,J=ot.trustedTypes,pt=J?J.createPolicy("lit-html",{createHTML:s=>s}):void 0,St="$lit$",x=`lit$${Math.random().toFixed(9).slice(2)}$`,Ct="?"+x,Jt=`<${Ct}>`,k=document,L=()=>k.createComment(""),j=s=>s===null||typeof s!="object"&&typeof s!="function",nt=Array.isArray,qt=s=>nt(s)||typeof s?.[Symbol.iterator]=="function",Q=`[ 	
\f\r]`,N=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,ut=/-->/g,mt=/>/g,S=RegExp(`>|${Q}(?:([^\\s"'>=/]+)(${Q}*=${Q}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),gt=/'/g,ft=/"/g,kt=/^(?:script|style|textarea|title)$/i,Pt=s=>(t,...e)=>({_$litType$:s,strings:t,values:e}),b=Pt(1),I=Pt(2),_=Symbol.for("lit-noChange"),g=Symbol.for("lit-nothing"),bt=new WeakMap,C=k.createTreeWalker(k,129);function Mt(s,t){if(!nt(s)||!s.hasOwnProperty("raw"))throw Error("invalid template strings array");return pt!==void 0?pt.createHTML(t):t}const Kt=(s,t)=>{const e=s.length-1,i=[];let o,n=t===2?"<svg>":t===3?"<math>":"",r=N;for(let c=0;c<e;c++){const a=s[c];let h,u,l=-1,d=0;for(;d<a.length&&(r.lastIndex=d,u=r.exec(a),u!==null);)d=r.lastIndex,r===N?u[1]==="!--"?r=ut:u[1]!==void 0?r=mt:u[2]!==void 0?(kt.test(u[2])&&(o=RegExp("</"+u[2],"g")),r=S):u[3]!==void 0&&(r=S):r===S?u[0]===">"?(r=o??N,l=-1):u[1]===void 0?l=-2:(l=r.lastIndex-u[2].length,h=u[1],r=u[3]===void 0?S:u[3]==='"'?ft:gt):r===ft||r===gt?r=S:r===ut||r===mt?r=N:(r=S,o=void 0);const m=r===S&&s[c+1].startsWith("/>")?" ":"";n+=r===N?a+Jt:l>=0?(i.push(h),a.slice(0,l)+St+a.slice(l)+x+m):a+x+(l===-2?c:m)}return[Mt(s,n+(s[e]||"<?>")+(t===2?"</svg>":t===3?"</math>":"")),i]};class H{constructor({strings:t,_$litType$:e},i){let o;this.parts=[];let n=0,r=0;const c=t.length-1,a=this.parts,[h,u]=Kt(t,e);if(this.el=H.createElement(h,i),C.currentNode=this.el.content,e===2||e===3){const l=this.el.content.firstChild;l.replaceWith(...l.childNodes)}for(;(o=C.nextNode())!==null&&a.length<c;){if(o.nodeType===1){if(o.hasAttributes())for(const l of o.getAttributeNames())if(l.endsWith(St)){const d=u[r++],m=o.getAttribute(l).split(x),V=/([.?@])?(.*)/.exec(d);a.push({type:1,index:n,name:V[2],strings:m,ctor:V[1]==="."?Zt:V[1]==="?"?Xt:V[1]==="@"?Qt:Z}),o.removeAttribute(l)}else l.startsWith(x)&&(a.push({type:6,index:n}),o.removeAttribute(l));if(kt.test(o.tagName)){const l=o.textContent.split(x),d=l.length-1;if(d>0){o.textContent=J?J.emptyScript:"";for(let m=0;m<d;m++)o.append(l[m],L()),C.nextNode(),a.push({type:2,index:++n});o.append(l[d],L())}}}else if(o.nodeType===8)if(o.data===Ct)a.push({type:2,index:n});else{let l=-1;for(;(l=o.data.indexOf(x,l+1))!==-1;)a.push({type:7,index:n}),l+=x.length-1}n++}}static createElement(t,e){const i=k.createElement("template");return i.innerHTML=t,i}}function O(s,t,e=s,i){if(t===_)return t;let o=i!==void 0?e._$Co?.[i]:e._$Cl;const n=j(t)?void 0:t._$litDirective$;return o?.constructor!==n&&(o?._$AO?.(!1),n===void 0?o=void 0:(o=new n(s),o._$AT(s,e,i)),i!==void 0?(e._$Co??=[])[i]=o:e._$Cl=o),o!==void 0&&(t=O(s,o._$AS(s,t.values),o,i)),t}class Yt{constructor(t,e){this._$AV=[],this._$AN=void 0,this._$AD=t,this._$AM=e}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(t){const{el:{content:e},parts:i}=this._$AD,o=(t?.creationScope??k).importNode(e,!0);C.currentNode=o;let n=C.nextNode(),r=0,c=0,a=i[0];for(;a!==void 0;){if(r===a.index){let h;a.type===2?h=new F(n,n.nextSibling,this,t):a.type===1?h=new a.ctor(n,a.name,a.strings,this,t):a.type===6&&(h=new te(n,this,t)),this._$AV.push(h),a=i[++c]}r!==a?.index&&(n=C.nextNode(),r++)}return C.currentNode=k,o}p(t){let e=0;for(const i of this._$AV)i!==void 0&&(i.strings!==void 0?(i._$AI(t,i,e),e+=i.strings.length-2):i._$AI(t[e])),e++}}class F{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(t,e,i,o){this.type=2,this._$AH=g,this._$AN=void 0,this._$AA=t,this._$AB=e,this._$AM=i,this.options=o,this._$Cv=o?.isConnected??!0}get parentNode(){let t=this._$AA.parentNode;const e=this._$AM;return e!==void 0&&t?.nodeType===11&&(t=e.parentNode),t}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(t,e=this){t=O(this,t,e),j(t)?t===g||t==null||t===""?(this._$AH!==g&&this._$AR(),this._$AH=g):t!==this._$AH&&t!==_&&this._(t):t._$litType$!==void 0?this.$(t):t.nodeType!==void 0?this.T(t):qt(t)?this.k(t):this._(t)}O(t){return this._$AA.parentNode.insertBefore(t,this._$AB)}T(t){this._$AH!==t&&(this._$AR(),this._$AH=this.O(t))}_(t){this._$AH!==g&&j(this._$AH)?this._$AA.nextSibling.data=t:this.T(k.createTextNode(t)),this._$AH=t}$(t){const{values:e,_$litType$:i}=t,o=typeof i=="number"?this._$AC(t):(i.el===void 0&&(i.el=H.createElement(Mt(i.h,i.h[0]),this.options)),i);if(this._$AH?._$AD===o)this._$AH.p(e);else{const n=new Yt(o,this),r=n.u(this.options);n.p(e),this.T(r),this._$AH=n}}_$AC(t){let e=bt.get(t.strings);return e===void 0&&bt.set(t.strings,e=new H(t)),e}k(t){nt(this._$AH)||(this._$AH=[],this._$AR());const e=this._$AH;let i,o=0;for(const n of t)o===e.length?e.push(i=new F(this.O(L()),this.O(L()),this,this.options)):i=e[o],i._$AI(n),o++;o<e.length&&(this._$AR(i&&i._$AB.nextSibling,o),e.length=o)}_$AR(t=this._$AA.nextSibling,e){for(this._$AP?.(!1,!0,e);t&&t!==this._$AB;){const i=t.nextSibling;t.remove(),t=i}}setConnected(t){this._$AM===void 0&&(this._$Cv=t,this._$AP?.(t))}}class Z{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(t,e,i,o,n){this.type=1,this._$AH=g,this._$AN=void 0,this.element=t,this.name=e,this._$AM=o,this.options=n,i.length>2||i[0]!==""||i[1]!==""?(this._$AH=Array(i.length-1).fill(new String),this.strings=i):this._$AH=g}_$AI(t,e=this,i,o){const n=this.strings;let r=!1;if(n===void 0)t=O(this,t,e,0),r=!j(t)||t!==this._$AH&&t!==_,r&&(this._$AH=t);else{const c=t;let a,h;for(t=n[0],a=0;a<n.length-1;a++)h=O(this,c[i+a],e,a),h===_&&(h=this._$AH[a]),r||=!j(h)||h!==this._$AH[a],h===g?t=g:t!==g&&(t+=(h??"")+n[a+1]),this._$AH[a]=h}r&&!o&&this.j(t)}j(t){t===g?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,t??"")}}class Zt extends Z{constructor(){super(...arguments),this.type=3}j(t){this.element[this.name]=t===g?void 0:t}}class Xt extends Z{constructor(){super(...arguments),this.type=4}j(t){this.element.toggleAttribute(this.name,!!t&&t!==g)}}class Qt extends Z{constructor(t,e,i,o,n){super(t,e,i,o,n),this.type=5}_$AI(t,e=this){if((t=O(this,t,e,0)??g)===_)return;const i=this._$AH,o=t===g&&i!==g||t.capture!==i.capture||t.once!==i.once||t.passive!==i.passive,n=t!==g&&(i===g||o);o&&this.element.removeEventListener(this.name,this,i),n&&this.element.addEventListener(this.name,this,t),this._$AH=t}handleEvent(t){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,t):this._$AH.handleEvent(t)}}class te{constructor(t,e,i){this.element=t,this.type=6,this._$AN=void 0,this._$AM=e,this.options=i}get _$AU(){return this._$AM._$AU}_$AI(t){O(this,t)}}const ee=ot.litHtmlPolyfillSupport;ee?.(H,F),(ot.litHtmlVersions??=[]).push("3.3.0");const se=(s,t,e)=>{const i=e?.renderBefore??t;let o=i._$litPart$;if(o===void 0){const n=e?.renderBefore??null;i._$litPart$=o=new F(t.insertBefore(L(),n),n,void 0,e??{})}return o._$AI(s),o};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const rt=globalThis;let y=class extends T{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){const t=super.createRenderRoot();return this.renderOptions.renderBefore??=t.firstChild,t}update(t){const e=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(t),this._$Do=se(e,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return _}};y._$litElement$=!0,y.finalized=!0,rt.litElementHydrateSupport?.({LitElement:y});const ie=rt.litElementPolyfillSupport;ie?.({LitElement:y});(rt.litElementVersions??=[]).push("4.2.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const A=s=>(t,e)=>{e!==void 0?e.addInitializer(()=>{customElements.define(s,t)}):customElements.define(s,t)};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const oe={attribute:!0,type:String,converter:W,reflect:!1,hasChanged:it},ne=(s=oe,t,e)=>{const{kind:i,metadata:o}=e;let n=globalThis.litPropertyMetadata.get(o);if(n===void 0&&globalThis.litPropertyMetadata.set(o,n=new Map),i==="setter"&&((s=Object.create(s)).wrapped=!0),n.set(e.name,s),i==="accessor"){const{name:r}=e;return{set(c){const a=t.get.call(this);t.set.call(this,c),this.requestUpdate(r,a,s)},init(c){return c!==void 0&&this.C(r,void 0,s,c),c}}}if(i==="setter"){const{name:r}=e;return function(c){const a=this[r];t.call(this,c),this.requestUpdate(r,a,s)}}throw Error("Unsupported decorator location: "+i)};function f(s){return(t,e)=>typeof e=="object"?ne(s,t,e):((i,o,n)=>{const r=o.hasOwnProperty(n);return o.constructor.createProperty(n,i),r?Object.getOwnPropertyDescriptor(o,n):void 0})(s,t,e)}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function M(s){return f({...s,state:!0,attribute:!1})}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const re=(s,t,e)=>(e.configurable=!0,e.enumerable=!0,Reflect.decorate&&typeof t!="object"&&Object.defineProperty(s,t,e),e);/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function D(s,t){return(e,i,o)=>{const n=r=>r.renderRoot?.querySelector(s)??null;return re(e,i,{get(){return n(this)}})}}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Et={ATTRIBUTE:1},Tt=s=>(...t)=>({_$litDirective$:s,values:t});let It=class{constructor(t){}get _$AU(){return this._$AM._$AU}_$AT(t,e,i){this._$Ct=t,this._$AM=e,this._$Ci=i}_$AS(t,e){return this.update(t,e)}update(t,e){return this.render(...e)}};/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const at=Tt(class extends It{constructor(s){if(super(s),s.type!==Et.ATTRIBUTE||s.name!=="class"||s.strings?.length>2)throw Error("`classMap()` can only be used in the `class` attribute and must be the only part in the attribute.")}render(s){return" "+Object.keys(s).filter(t=>s[t]).join(" ")+" "}update(s,[t]){if(this.st===void 0){this.st=new Set,s.strings!==void 0&&(this.nt=new Set(s.strings.join(" ").split(/\s/).filter(i=>i!=="")));for(const i in t)t[i]&&!this.nt?.has(i)&&this.st.add(i);return this.render(t)}const e=s.element.classList;for(const i of this.st)i in t||(e.remove(i),this.st.delete(i));for(const i in t){const o=!!t[i];o===this.st.has(i)||this.nt?.has(i)||(o?(e.add(i),this.st.add(i)):(e.remove(i),this.st.delete(i)))}return _}});/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Ot="important",ae=" !"+Ot,Rt=Tt(class extends It{constructor(s){if(super(s),s.type!==Et.ATTRIBUTE||s.name!=="style"||s.strings?.length>2)throw Error("The `styleMap` directive must be used in the `style` attribute and must be the only part in the attribute.")}render(s){return Object.keys(s).reduce((t,e)=>{const i=s[e];return i==null?t:t+`${e=e.includes("-")?e:e.replace(/(?:^(webkit|moz|ms|o)|)(?=[A-Z])/g,"-$&").toLowerCase()}:${i};`},"")}update(s,[t]){const{style:e}=s.element;if(this.ft===void 0)return this.ft=new Set(Object.keys(t)),this.render(t);for(const i of this.ft)t[i]==null&&(this.ft.delete(i),i.includes("-")?e.removeProperty(i):e[i]=null);for(const i in t){const o=t[i];if(o!=null){this.ft.add(i);const n=typeof o=="string"&&o.endsWith(ae);i.includes("-")||n?e.setProperty(i,n?o.slice(0,-11):o,n?Ot:""):e[i]=o}}return _}});/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */class q{get text(){const t=this.serverContent?.modelTurn?.parts;if(!t?.length)return;const e=t.map(i=>typeof i?.text=="string"&&!i?.thought?i.text:"").filter(Boolean);return e.length>0?e.join(""):void 0}get data(){const t=this.serverContent?.modelTurn?.parts;if(!t?.length)return;const e=t.map(i=>i?.inlineData?.data||"").filter(Boolean);return e.length>0?e.join(""):void 0}static fromRaw(t){return Object.assign(new q,t)}}class U{get audioChunk(){return this.serverContent?.audioChunks?.[0]}static fromRaw(t){return Object.assign(new U,t)}}function Dt(){try{if(typeof sessionStorage<"u"){let s=sessionStorage.getItem("__ais_cid");return(!s||!/^[a-zA-Z0-9_-]{8,128}$/.test(s))&&(s=typeof crypto<"u"&&typeof crypto.randomUUID=="function"?crypto.randomUUID():Array.from({length:24},()=>Math.floor(Math.random()*16).toString(16)).join(""),sessionStorage.setItem("__ais_cid",s)),s}}catch{}return"anonclient0001"}async function E(s,t){const e=await fetch(s,{method:"POST",headers:{"Content-Type":"application/json","x-client-id":Dt()},body:JSON.stringify(t)}),i=await e.json().catch(()=>({}));if(!e.ok)throw new Error(i.error||`Request failed with status ${e.status}`);return i}async function yt(s,t){const e=await fetch(s,{method:"POST",headers:{"Content-Type":"application/json","x-client-id":Dt()},body:JSON.stringify(t)});if(!e.ok){const o=await e.json().catch(()=>({}));throw new Error(o.error||`Request failed with status ${e.status}`)}async function*i(){if(!e.body)return;const o=e.body.getReader(),n=new TextDecoder;let r="";for(;;){const{value:c,done:a}=await o.read();if(a)break;r+=n.decode(c,{stream:!0});const h=r.split(`
`);r=h.pop()||"";for(const u of h)u.trim()&&(yield JSON.parse(u))}r.trim()&&(yield JSON.parse(r))}return i()}function vt(){return`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/api/live-ws`}class le{constructor(t){this.models={generateContent:async e=>await E("/api/generate-content",e),generateContentStream:async e=>await yt("/api/generate-content-stream",e),generateImages:async e=>await E("/api/generate-images",e),generateVideos:async e=>await E("/api/generate-videos",e),embedContent:async e=>await E("/api/embed-content",e)},this.operations={getVideosOperation:async e=>await E("/api/videos-operation",e)},this.chats={create:e=>{const i=Math.random().toString(36).slice(2)+"_"+Date.now().toString(36),{model:o,config:n,history:r}=e||{};return{sendMessage:async c=>await E("/api/chat-message",{sessionId:i,model:o,config:n,history:r,message:c?.message,msgConfig:c?.config}),sendMessageStream:async c=>await yt("/api/chat-stream",{sessionId:i,model:o,config:n,history:r,message:c?.message,msgConfig:c?.config})}}},this.live={connect:e=>new Promise((i,o)=>{const n=new WebSocket(vt());let r=!1,c=!1;const a=[],h=l=>{n.readyState===WebSocket.OPEN&&n.send(JSON.stringify(l))},u={setupComplete:{},sendRealtimeInput:l=>{h({type:"sendRealtimeInput",params:l})},sendClientContent:l=>{h({type:"sendClientContent",params:l})},sendToolResponse:l=>{h({type:"sendToolResponse",params:l})},close:()=>{h({type:"close"}),n.close()},conn:{close:()=>n.close()}};n.onopen=()=>{h({type:"connect_live",model:e?.model,config:e?.config,apiVersion:this.apiVersion})},n.onmessage=l=>{try{const d=JSON.parse(String(l.data));if(d.type==="connected")u.setupComplete=d.setupComplete||{},r=!0,i(u),queueMicrotask(()=>{for(e?.callbacks?.onopen?.(),c=!0;a.length>0;){const m=a.shift();e?.callbacks?.onmessage?.(q.fromRaw(m))}});else if(d.type==="message")c?e?.callbacks?.onmessage?.(q.fromRaw(d.data)):a.push(d.data);else if(d.type==="error"){const m=new Error(d.message||"Live WebSocket error");m.error=m,r||(r=!0,o(m)),e?.callbacks?.onerror?.(m)}else d.type==="close"&&e?.callbacks?.onclose?.({code:d.code||1e3,reason:d.reason||""})}catch(d){console.error("[genaiProxy] Failed to parse WS message:",d)}},n.onerror=l=>{r||(r=!0,o(l)),e?.callbacks?.onerror?.(l)},n.onclose=l=>{r||(r=!0,o(new Error(`WebSocket closed before connect (${l.code})`))),e?.callbacks?.onclose?.(l)}}),music:{connect:e=>new Promise((i,o)=>{const n=new WebSocket(vt());let r=!1,c=!1;const a=[],h=l=>{n.readyState===WebSocket.OPEN&&n.send(JSON.stringify(l))},u={setWeightedPrompts:async l=>{h({type:"setWeightedPrompts",params:l})},setMusicGenerationConfig:async l=>{h({type:"setMusicGenerationConfig",params:l})},play:()=>{h({type:"play"})},pause:()=>{h({type:"pause"})},stop:()=>{h({type:"stop"})},resetContext:()=>{h({type:"resetContext"})},close:()=>{h({type:"close"}),n.close()},conn:{close:()=>n.close()}};n.onopen=()=>{h({type:"connect_music",model:e?.model,apiVersion:this.apiVersion||"v1alpha"})},n.onmessage=l=>{try{const d=JSON.parse(String(l.data));if(d.type==="connected")r=!0,i(u),queueMicrotask(()=>{for(e?.callbacks?.onopen?.(),c=!0,a.some(m=>m?.setupComplete)||e?.callbacks?.onmessage?.(U.fromRaw({setupComplete:{}}));a.length>0;){const m=a.shift();e?.callbacks?.onmessage?.(U.fromRaw(m))}});else if(d.type==="message")c?e?.callbacks?.onmessage?.(U.fromRaw(d.data)):a.push(d.data);else if(d.type==="error"){const m=new Error(d.message||"Live Music WebSocket error");r||(r=!0,o(m)),e?.callbacks?.onerror?.(m)}else d.type==="close"&&e?.callbacks?.onclose?.({code:d.code||1e3,reason:d.reason||""})}catch(d){console.error("[genaiProxy] Failed to parse Music WS message:",d)}},n.onerror=l=>{r||(r=!0,o(l)),e?.callbacks?.onerror?.(l)},n.onclose=l=>{r||(r=!0,o(new Error(`Music WebSocket closed before connect (${l.code})`))),e?.callbacks?.onclose?.(l)}})}},this.apiVersion=t?.apiVersion||t?.httpOptions?.apiVersion}}/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */function ce(s){const t=atob(s),e=t.length,i=new Uint8Array(e);for(let o=0;o<e;o++)i[o]=t.charCodeAt(o);return i}async function he(s,t,e,i){const o=t.createBuffer(i,s.length/2/i,e),n=new Int16Array(s.buffer),r=n.length,c=new Float32Array(r);for(let a=0;a<r;a++)c[a]=n[a]/32768;for(let a=0;a<i;a++){const h=c.filter((u,l)=>l%i===a);o.copyToChannel(h,a)}return o}var de=Object.defineProperty,pe=Object.getOwnPropertyDescriptor,p=(s,t,e,i)=>{for(var o=i>1?void 0:i?pe(t,e):t,n=s.length-1,r;n>=0;n--)(r=s[n])&&(o=(i?r(t,e,o):r(o))||o);return i&&o&&de(t,e,o),o};const ue=new le({apiKey:"server-side",apiVersion:"v1alpha"});let me="lyria-realtime-exp";function wt(s,t){let e=0;return(...i)=>{const o=Date.now();o-e>=t&&(s(...i),e=o)}}const $t=["Bossa Nova","Minimal Techno","Drum and Bass","Post Punk","Shoegaze","Funk","Chiptune","Lush Strings","Sparkling Arpeggios","Staccato Rhythms","Punchy Kick","Dubstep","K Pop","Neo Soul","Trip Hop","Thrash"],tt=["#9900ff","#5200ff","#ff25f6","#2af6de","#ffdd28","#3dffab","#d8ff3e","#d9b2ff"];function Nt(s){const t=tt.filter(e=>!s.includes(e));return t.length===0?tt[Math.floor(Math.random()*tt.length)]:t[Math.floor(Math.random()*t.length)]}let R=class extends y{constructor(){super(),this.value=0,this.color="#000",this.dragStartPos=0,this.dragStartValue=0,this.containerBounds=null,this.handlePointerDown=this.handlePointerDown.bind(this),this.handlePointerMove=this.handlePointerMove.bind(this),this.handleTouchMove=this.handleTouchMove.bind(this),this.handlePointerUp=this.handlePointerUp.bind(this)}handlePointerDown(s){s.preventDefault(),this.containerBounds=this.scrollContainer.getBoundingClientRect(),this.dragStartPos=s.clientY,this.dragStartValue=this.value,document.body.classList.add("dragging"),window.addEventListener("pointermove",this.handlePointerMove),window.addEventListener("touchmove",this.handleTouchMove,{passive:!1}),window.addEventListener("pointerup",this.handlePointerUp,{once:!0}),this.updateValueFromPosition(s.clientY)}handlePointerMove(s){this.updateValueFromPosition(s.clientY)}handleTouchMove(s){s.preventDefault(),this.updateValueFromPosition(s.touches[0].clientY)}handlePointerUp(s){window.removeEventListener("pointermove",this.handlePointerMove),document.body.classList.remove("dragging"),this.containerBounds=null}handleWheel(s){s.preventDefault();const t=s.deltaY;this.value=this.value+t*-.005,this.value=Math.max(0,Math.min(2,this.value)),this.dispatchInputEvent()}updateValueFromPosition(s){if(!this.containerBounds)return;const t=this.containerBounds.height,e=s-this.containerBounds.top,i=1-Math.max(0,Math.min(t,e))/t;this.value=i*2,this.dispatchInputEvent()}dispatchInputEvent(){this.dispatchEvent(new CustomEvent("input",{detail:this.value}))}render(){const s=this.value/2*100,t=Rt({height:`${s}%`,backgroundColor:this.color,display:this.value>.01?"block":"none"}),e=this.value.toFixed(2);return b`
      <div
        class="scroll-container"
        @pointerdown=${this.handlePointerDown}
        @wheel=${this.handleWheel}>
        <div class="slider-container">
          <div id="thumb" style=${t}></div>
        </div>
        <div class="value-display">${e}</div>
      </div>
    `}};R.styles=P`
    :host {
      cursor: ns-resize;
      position: relative;
      height: 100%;
      display: flex;
      justify-content: center;
      flex-direction: column;
      align-items: center;
      padding: 5px;
    }
    .scroll-container {
      width: 100%;
      flex-grow: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
    }
    .value-display {
      font-size: 1.3vmin;
      color: #ccc;
      margin: 0.5vmin 0;
      user-select: none;
      text-align: center;
    }
    .slider-container {
      position: relative;
      width: 10px;
      height: 100%;
      background-color: #0009;
      border-radius: 4px;
    }
    #thumb {
      position: absolute;
      bottom: 0;
      left: 0;
      width: 100%;
      border-radius: 4px;
      box-shadow: 0 0 3px rgba(0, 0, 0, 0.7);
    }
  `;p([f({type:Number})],R.prototype,"value",2);p([f({type:String})],R.prototype,"color",2);p([D(".scroll-container")],R.prototype,"scrollContainer",2);R=p([A("weight-slider")],R);class X extends y{static{this.styles=P`
    :host {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    :host(:hover) svg {
      transform: scale(1.2);
    }
    svg {
      width: 100%;
      height: 100%;
      transition: transform 0.5s cubic-bezier(0.25, 1.56, 0.32, 0.99);
    }
    .hitbox {
      pointer-events: all;
      position: absolute;
      width: 65%;
      aspect-ratio: 1;
      top: 9%;
      border-radius: 50%;
      cursor: pointer;
    }
  `}renderIcon(){return I``}renderSVG(){return b` <svg
      width="140"
      height="140"
      viewBox="0 -10 140 150"
      fill="none"
      xmlns="http://www.w3.org/2000/svg">
      <rect
        x="22"
        y="6"
        width="96"
        height="96"
        rx="48"
        fill="black"
        fill-opacity="0.05" />
      <rect
        x="23.5"
        y="7.5"
        width="93"
        height="93"
        rx="46.5"
        stroke="black"
        stroke-opacity="0.3"
        stroke-width="3" />
      <g filter="url(#filter0_ddi_1048_7373)">
        <rect
          x="25"
          y="9"
          width="90"
          height="90"
          rx="45"
          fill="white"
          fill-opacity="0.05"
          shape-rendering="crispEdges" />
      </g>
      ${this.renderIcon()}
      <defs>
        <filter
          id="filter0_ddi_1048_7373"
          x="0"
          y="0"
          width="140"
          height="140"
          filterUnits="userSpaceOnUse"
          color-interpolation-filters="sRGB">
          <feFlood flood-opacity="0" result="BackgroundImageFix" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="2" />
          <feGaussianBlur stdDeviation="4" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
          <feBlend
            mode="normal"
            in2="BackgroundImageFix"
            result="effect1_dropShadow_1048_7373" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="16" />
          <feGaussianBlur stdDeviation="12.5" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
          <feBlend
            mode="normal"
            in2="effect1_dropShadow_1048_7373"
            result="effect2_dropShadow_1048_7373" />
          <feBlend
            mode="normal"
            in="SourceGraphic"
            in2="effect2_dropShadow_1048_7373"
            result="shape" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="3" />
          <feGaussianBlur stdDeviation="1.5" />
          <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.05 0" />
          <feBlend
            mode="normal"
            in2="shape"
            result="effect3_innerShadow_1048_7373" />
        </filter>
      </defs>
    </svg>`}render(){return b`${this.renderSVG()}<div class="hitbox"></div>`}}let K=class extends X{constructor(){super(...arguments),this.playbackState="stopped"}renderPause(){return I`<path
      d="M75.0037 69V39H83.7537V69H75.0037ZM56.2537 69V39H65.0037V69H56.2537Z"
      fill="#FEFEFE"
    />`}renderPlay(){return I`<path d="M60 71.5V36.5L87.5 54L60 71.5Z" fill="#FEFEFE" />`}renderLoading(){return I`<path shape-rendering="crispEdges" class="loader" d="M70,74.2L70,74.2c-10.7,0-19.5-8.7-19.5-19.5l0,0c0-10.7,8.7-19.5,19.5-19.5
            l0,0c10.7,0,19.5,8.7,19.5,19.5l0,0"/>`}renderIcon(){return this.playbackState==="playing"?this.renderPause():this.playbackState==="loading"?this.renderLoading():this.renderPlay()}};K.styles=[X.styles,P`
      .loader {
        stroke: #ffffff;
        stroke-width: 3;
        stroke-linecap: round;
        animation: spin linear 1s infinite;
        transform-origin: center;
        transform-box: fill-box;
      }
      @keyframes spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(359deg);
        }
      }
    `];p([f({type:String})],K.prototype,"playbackState",2);K=p([A("play-pause-button")],K);let xt=class extends X{renderResetIcon(){return I`<path fill="#fefefe" d="M71,77.1c-2.9,0-5.7-0.6-8.3-1.7s-4.8-2.6-6.7-4.5c-1.9-1.9-3.4-4.1-4.5-6.7c-1.1-2.6-1.7-5.3-1.7-8.3h4.7
      c0,4.6,1.6,8.5,4.8,11.7s7.1,4.8,11.7,4.8c4.6,0,8.5-1.6,11.7-4.8c3.2-3.2,4.8-7.1,4.8-11.7s-1.6-8.5-4.8-11.7
      c-3.2-3.2-7.1-4.8-11.7-4.8h-0.4l3.7,3.7L71,46.4L61.5,37l9.4-9.4l3.3,3.4l-3.7,3.7H71c2.9,0,5.7,0.6,8.3,1.7
      c2.6,1.1,4.8,2.6,6.7,4.5c1.9,1.9,3.4,4.1,4.5,6.7c1.1,2.6,1.7,5.3,1.7,8.3c0,2.9-0.6,5.7-1.7,8.3c-1.1,2.6-2.6,4.8-4.5,6.7
      s-4.1,3.4-6.7,4.5C76.7,76.5,73.9,77.1,71,77.1z"/>`}renderIcon(){return this.renderResetIcon()}};xt=p([A("reset-button")],xt);let _t=class extends X{renderAddIcon(){return I`<path d="M67 40 H73 V52 H85 V58 H73 V70 H67 V58 H55 V52 H67 Z" fill="#FEFEFE" />`}renderIcon(){return this.renderAddIcon()}};_t=p([A("add-prompt-button")],_t);let z=class extends y{constructor(){super(...arguments),this.message="",this.showing=!1}render(){return b`<div class=${at({showing:this.showing,toast:!0})}>
      <div class="message">${this.message}</div>
      <button @click=${this.hide}>✕</button>
    </div>`}show(s){this.showing=!0,this.message=s}hide(){this.showing=!1}};z.styles=P`
    .toast {
      line-height: 1.6;
      position: fixed;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      background-color: #000;
      color: white;
      padding: 15px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 15px;
      min-width: 200px;
      max-width: 80vw;
      transition: transform 0.5s cubic-bezier(0.19, 1, 0.22, 1);
      z-index: 11;
    }
    button {
      border-radius: 100px;
      aspect-ratio: 1;
      border: none;
      color: #000;
      cursor: pointer;
    }
    .toast:not(.showing) {
      transition-duration: 1s;
      transform: translate(-50%, -200%);
    }
  `;p([f({type:String})],z.prototype,"message",2);p([f({type:Boolean})],z.prototype,"showing",2);z=p([A("toast-message")],z);let w=class extends y{constructor(){super(...arguments),this.promptId="",this.text="",this.weight=0,this.color=""}handleTextKeyDown(s){s.key==="Enter"&&(s.preventDefault(),this.updateText(),s.target.blur())}dispatchPromptChange(){this.dispatchEvent(new CustomEvent("prompt-changed",{detail:{promptId:this.promptId,text:this.text,weight:this.weight,color:this.color}}))}updateText(){console.log("updateText");const s=this.textInput.textContent?.trim();if(s===""){this.textInput.textContent=this.text;return}this.text=s,this.dispatchPromptChange()}updateWeight(){this.weight=this.weightInput.value,this.dispatchPromptChange()}dispatchPromptRemoved(){this.dispatchEvent(new CustomEvent("prompt-removed",{detail:this.promptId,bubbles:!0,composed:!0}))}render(){const s=at({prompt:!0});return b`<div class=${s}>
      <button class="remove-button" @click=${this.dispatchPromptRemoved}
        >×</button
      >
      <weight-slider
        id="weight"
        value=${this.weight}
        color=${this.color}
        @input=${this.updateWeight}></weight-slider>
      <div class="controls">
        <span
          id="text"
          spellcheck="false"
          contenteditable="plaintext-only"
          @keydown=${this.handleTextKeyDown}
          @blur=${this.updateText}
          >${this.text}</span
        >
      </div>
    </div>`}};w.styles=P`
    .prompt {
      position: relative;
      height: 100%;
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      box-sizing: border-box;
      overflow: hidden;
      background-color: #2a2a2a;
      border-radius: 5px;
    }
    .remove-button {
      position: absolute;
      top: 1.2vmin;
      left: 1.2vmin;
      background: #666;
      color: #fff;
      border: none;
      border-radius: 50%;
      width: 2.8vmin;
      height: 2.8vmin;
      font-size: 1.8vmin;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 2.8vmin;
      cursor: pointer;
      opacity: 0.5;
      transition: opacity 0.2s;
      z-index: 10;
    }
    .remove-button:hover {
      opacity: 1;
    }
    weight-slider {
      /* Calculate height: 100% of parent minus controls height and margin */
      max-height: calc(100% - 9vmin);
      flex: 1;
      min-height: 10vmin;
      width: 100%;
      box-sizing: border-box;
      overflow: hidden;
      margin: 2vmin 0 1vmin;
    }
    .controls {
      display: flex;
      flex-direction: column;
      flex-shrink: 0;
      align-items: center;
      gap: 0.2vmin;
      width: 100%;
      height: 8vmin;
      padding: 0 0.5vmin;
      box-sizing: border-box;
      margin-bottom: 1vmin;
    }
    #text {
      font-family: 'Google Sans', sans-serif;
      font-size: 1.8vmin;
      width: 100%;
      flex-grow: 1;
      max-height: 100%;
      padding: 0.4vmin;
      box-sizing: border-box;
      text-align: center;
      word-wrap: break-word;
      overflow-y: auto;
      border: none;
      outline: none;
      -webkit-font-smoothing: antialiased;
      color: #fff;
      scrollbar-width: thin;
      scrollbar-color: #666 #1a1a1a;
    }
    #text::-webkit-scrollbar {
      width: 6px;
    }
    #text::-webkit-scrollbar-track {
      background: #0009;
      border-radius: 3px;
    }
    #text::-webkit-scrollbar-thumb {
      background-color: #666;
      border-radius: 3px;
    }
    :host([filtered='true']) #text {
      background: #da2000;
    }
  `;p([f({type:String,reflect:!0})],w.prototype,"promptId",2);p([f({type:String})],w.prototype,"text",2);p([f({type:Number})],w.prototype,"weight",2);p([f({type:String})],w.prototype,"color",2);p([D("weight-slider")],w.prototype,"weightInput",2);p([D("#text")],w.prototype,"textInput",2);w=p([A("prompt-controller")],w);let $=class extends y{constructor(){super(...arguments),this.defaultConfig={temperature:1.1,topK:40,guidance:4,musicGenerationMode:"QUALITY"},this.config=this.defaultConfig,this.showAdvanced=!1,this.autoDensity=!0,this.autoBrightness=!0}resetToDefaults(){this.config=this.defaultConfig,this.autoDensity=!0,this.lastDefinedDensity=void 0,this.autoBrightness=!0,this.lastDefinedBrightness=void 0,this.dispatchSettingsChange()}updateSliderBackground(s){if(s.type!=="range")return;const t=Number(s.min)||0,e=Number(s.max)||100,o=(Number(s.value)-t)/(e-t)*100;s.style.setProperty("--value-percent",`${o}%`)}handleInputChange(s){const t=s.target,e=t.id;let i=t.value;if(t.type==="number"||t.type==="range")i=t.value===""?void 0:Number(t.value),t.type==="range"&&this.updateSliderBackground(t);else if(t.type==="checkbox")i=t.checked;else if(t.type==="select-one"){const n=t;n.options[n.selectedIndex]?.disabled?i=void 0:i=t.value}const o={...this.config,[e]:i};o.density!==void 0&&(this.lastDefinedDensity=o.density,console.log(this.lastDefinedDensity)),o.brightness!==void 0&&(this.lastDefinedBrightness=o.brightness),e==="auto-density"?(this.autoDensity=!!i,o.density=this.autoDensity?void 0:this.lastDefinedDensity):e==="auto-brightness"&&(this.autoBrightness=!!i,o.brightness=this.autoBrightness?void 0:this.lastDefinedBrightness),this.config=o,this.dispatchSettingsChange()}updated(s){super.updated(s),s.has("config")&&this.shadowRoot?.querySelectorAll('input[type="range"]').forEach(t=>{const e=this.config[t.id];typeof e=="number"?t.value=String(e):(t.id==="density"||t.id==="brightness")&&(t.value=String(e??.5)),this.updateSliderBackground(t)})}dispatchSettingsChange(){this.dispatchEvent(new CustomEvent("settings-changed",{detail:this.config,bubbles:!0,composed:!0}))}toggleAdvancedSettings(){this.showAdvanced=!this.showAdvanced}render(){const s=this.config,t=at({"advanced-settings":!0,visible:this.showAdvanced}),e=new Map([["Quality","QUALITY"],["Diversity","DIVERSITY"],["Vocalization","VOCALIZATION"]]),i=new Map([["Auto","SCALE_UNSPECIFIED"],["C Major / A Minor","C_MAJOR_A_MINOR"],["C# Major / A# Minor","D_FLAT_MAJOR_B_FLAT_MINOR"],["D Major / B Minor","D_MAJOR_B_MINOR"],["D# Major / C Minor","E_FLAT_MAJOR_C_MINOR"],["E Major / C# Minor","E_MAJOR_D_FLAT_MINOR"],["F Major / D Minor","F_MAJOR_D_MINOR"],["F# Major / D# Minor","G_FLAT_MAJOR_E_FLAT_MINOR"],["G Major / E Minor","G_MAJOR_E_MINOR"],["G# Major / F Minor","A_FLAT_MAJOR_F_MINOR"],["A Major / F# Minor","A_MAJOR_G_FLAT_MINOR"],["A# Major / G Minor","B_FLAT_MAJOR_G_MINOR"],["B Major / G# Minor","B_MAJOR_A_FLAT_MINOR"]]);return b`
      <div class="core-settings-row">
        <div class="setting">
          <label for="temperature"
            >Temperature<span>${s.temperature.toFixed(1)}</span></label
          >
          <input
            type="range"
            id="temperature"
            min="0"
            max="3"
            step="0.1"
            .value=${s.temperature.toString()}
            @input=${this.handleInputChange} />
        </div>
        <div class="setting">
          <label for="guidance"
            >Guidance<span>${s.guidance.toFixed(1)}</span></label
          >
          <input
            type="range"
            id="guidance"
            min="0"
            max="6"
            step="0.1"
            .value=${s.guidance.toString()}
            @input=${this.handleInputChange} />
        </div>
        <div class="setting">
          <label for="topK">Top K<span>${s.topK}</span></label>
          <input
            type="range"
            id="topK"
            min="1"
            max="100"
            step="1"
            .value=${s.topK.toString()}
            @input=${this.handleInputChange} />
        </div>
      </div>
      <hr class="divider" />
      <div class=${t}>
        <div class="setting">
          <label for="seed">Seed</label>
          <input
            type="number"
            id="seed"
            .value=${s.seed??""}
            @input=${this.handleInputChange}
            placeholder="Auto" />
        </div>
        <div class="setting">
          <label for="bpm">BPM</label>
          <input
            type="number"
            id="bpm"
            min="60"
            max="180"
            .value=${s.bpm??""}
            @input=${this.handleInputChange}
            placeholder="Auto" />
        </div>
        <div class="setting" auto=${this.autoDensity}>
          <label for="density">Density</label>
          <input
            type="range"
            id="density"
            min="0"
            max="1"
            step="0.05"
            .value=${this.lastDefinedDensity}
            @input=${this.handleInputChange} />
          <div class="auto-row">
            <input
              type="checkbox"
              id="auto-density"
              .checked=${this.autoDensity}
              @input=${this.handleInputChange} />
            <label for="auto-density">Auto</label>
            <span>${(this.lastDefinedDensity??.5).toFixed(2)}</span>
          </div>
        </div>
        <div class="setting" auto=${this.autoBrightness}>
          <label for="brightness">Brightness</label>
          <input
            type="range"
            id="brightness"
            min="0"
            max="1"
            step="0.05"
            .value=${this.lastDefinedBrightness}
            @input=${this.handleInputChange} />
          <div class="auto-row">
            <input
              type="checkbox"
              id="auto-brightness"
              .checked=${this.autoBrightness}
              @input=${this.handleInputChange} />
            <label for="auto-brightness">Auto</label>
            <span>${(this.lastDefinedBrightness??.5).toFixed(2)}</span>
          </div>
        </div>
        <div class="setting">
          <label for="scale">Scale</label>
          <select
            id="scale"
            .value=${s.scale||"SCALE_UNSPECIFIED"}
            @change=${this.handleInputChange}>
            <option value="" disabled selected>Select Scale</option>
            ${[...i.entries()].map(([o,n])=>b`<option value=${n}>${o}</option>`)}
          </select>
        </div>
        <div class="setting">
          <label for="musicGenerationMode">Music generation mode</label>
          <select
            id="musicGenerationMode"
            .value=${s.musicGenerationMode||"QUALITY"}
            @change=${this.handleInputChange}>
            ${[...e.entries()].map(([o,n])=>b`<option value=${n}>${o}</option>`)}
          </select>
        </div>
        <div class="setting">
          <div class="setting checkbox-setting">
            <input
              type="checkbox"
              id="muteBass"
              .checked=${!!s.muteBass}
              @change=${this.handleInputChange} />
            <label for="muteBass" style="font-weight: normal;">Mute Bass</label>
          </div>
          <div class="setting checkbox-setting">
            <input
              type="checkbox"
              id="muteDrums"
              .checked=${!!s.muteDrums}
              @change=${this.handleInputChange} />
            <label for="muteDrums" style="font-weight: normal;"
              >Mute Drums</label
            >
          </div>
          <div class="setting checkbox-setting">
            <input
              type="checkbox"
              id="onlyBassAndDrums"
              .checked=${!!s.onlyBassAndDrums}
              @change=${this.handleInputChange} />
            <label for="onlyBassAndDrums" style="font-weight: normal;"
              >Only Bass & Drums</label
            >
          </div>
        </div>
      </div>
      <div class="advanced-toggle" @click=${this.toggleAdvancedSettings}>
        ${this.showAdvanced?"Hide":"Show"} Advanced Settings
      </div>
    `}};$.styles=P`
    :host {
      display: block;
      padding: 2vmin;
      background-color: #2a2a2a;
      color: #eee;
      box-sizing: border-box;
      border-radius: 5px;
      font-family: 'Google Sans', sans-serif;
      font-size: 1.5vmin;
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: #666 #1a1a1a;
      transition: width 0.3s ease-out max-height 0.3s ease-out;
    }
    :host([showadvanced]) {
      max-height: 40vmin;
    }
    :host::-webkit-scrollbar {
      width: 6px;
    }
    :host::-webkit-scrollbar-track {
      background: #1a1a1a;
      border-radius: 3px;
    }
    :host::-webkit-scrollbar-thumb {
      background-color: #666;
      border-radius: 3px;
    }
    .setting {
      margin-bottom: 0.5vmin;
      display: flex;
      flex-direction: column;
      gap: 0.5vmin;
    }
    label {
      font-weight: bold;
      display: flex;
      justify-content: space-between;
      align-items: center;
      white-space: nowrap;
      user-select: none;
    }
    label span:last-child {
      font-weight: normal;
      color: #ccc;
      min-width: 3em;
      text-align: right;
    }
    input[type='range'] {
      --track-height: 8px;
      --track-bg: #0009;
      --track-border-radius: 4px;
      --thumb-size: 16px;
      --thumb-bg: #5200ff;
      --thumb-border-radius: 50%;
      --thumb-box-shadow: 0 0 3px rgba(0, 0, 0, 0.7);
      --value-percent: 0%;
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: var(--track-height);
      background: transparent;
      cursor: pointer;
      margin: 0.5vmin 0;
      border: none;
      padding: 0;
      vertical-align: middle;
    }
    input[type='range']::-webkit-slider-runnable-track {
      width: 100%;
      height: var(--track-height);
      cursor: pointer;
      border: none;
      background: linear-gradient(
        to right,
        var(--thumb-bg) var(--value-percent),
        var(--track-bg) var(--value-percent)
      );
      border-radius: var(--track-border-radius);
    }
    input[type='range']::-moz-range-track {
      width: 100%;
      height: var(--track-height);
      cursor: pointer;
      background: var(--track-bg);
      border-radius: var(--track-border-radius);
      border: none;
    }
    input[type='range']::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      height: var(--thumb-size);
      width: var(--thumb-size);
      background: var(--thumb-bg);
      border-radius: var(--thumb-border-radius);
      box-shadow: var(--thumb-box-shadow);
      cursor: pointer;
      margin-top: calc((var(--thumb-size) - var(--track-height)) / -2);
    }
    input[type='range']::-moz-range-thumb {
      height: var(--thumb-size);
      width: var(--thumb-size);
      background: var(--thumb-bg);
      border-radius: var(--thumb-border-radius);
      box-shadow: var(--thumb-box-shadow);
      cursor: pointer;
      border: none;
    }
    input[type='number'],
    input[type='text'],
    select {
      background-color: #2a2a2a;
      color: #eee;
      border: 1px solid #666;
      border-radius: 3px;
      padding: 0.4vmin;
      font-size: 1.5vmin;
      font-family: inherit;
      box-sizing: border-box;
    }
    input[type='number'] {
      width: 6em;
    }
    input[type='text'] {
      width: 100%;
    }
    input[type='text']::placeholder {
      color: #888;
    }
    input[type='number']:focus,
    input[type='text']:focus {
      outline: none;
      border-color: #5200ff;
      box-shadow: 0 0 0 2px rgba(82, 0, 255, 0.3);
    }
    select {
      width: 100%;
    }
    select:focus {
      outline: none;
      border-color: #5200ff;
    }
    select option {
      background-color: #2a2a2a;
      color: #eee;
    }
    .checkbox-setting {
      flex-direction: row;
      align-items: center;
      gap: 1vmin;
    }
    input[type='checkbox'] {
      cursor: pointer;
      accent-color: #5200ff;
    }
    .core-settings-row {
      display: flex;
      flex-direction: row;
      flex-wrap: wrap;
      gap: 4vmin;
      margin-bottom: 1vmin;
      justify-content: space-evenly;
    }
    .core-settings-row .setting {
      min-width: 16vmin;
    }
    .core-settings-row label span:last-child {
      min-width: 2.5em;
    }
    .advanced-toggle {
      cursor: pointer;
      margin: 2vmin 0 1vmin 0;
      color: #aaa;
      text-decoration: underline;
      user-select: none;
      font-size: 1.4vmin;
      width: fit-content;
    }
    .advanced-toggle:hover {
      color: #eee;
    }
    .advanced-settings {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(10vmin, 1fr));
      gap: 3vmin;
      overflow: hidden;
      max-height: 0;
      opacity: 0;
      transition:
        max-height 0.3s ease-out,
        opacity 0.3s ease-out;
    }
    .advanced-settings.visible {
      max-width: 120vmin;
      max-height: 40vmin;
      opacity: 1;
    }
    hr.divider {
      display: none;
      border: none;
      border-top: 1px solid #666;
      margin: 2vmin 0;
      width: 100%;
    }
    :host([showadvanced]) hr.divider {
      display: block;
    }
    .auto-row {
      display: flex;
      align-items: center;
      gap: 0.5vmin;
    }
    .setting[auto='true'] input[type='range'] {
      pointer-events: none;
      filter: grayscale(100%);
    }
    .auto-row span {
      margin-left: auto;
    }
    .auto-row label {
      cursor: pointer;
    }
    .auto-row input[type='checkbox'] {
      cursor: pointer;
      margin: 0;
    }
  `;p([M()],$.prototype,"config",2);p([M()],$.prototype,"showAdvanced",2);p([M()],$.prototype,"autoDensity",2);p([M()],$.prototype,"lastDefinedDensity",2);p([M()],$.prototype,"autoBrightness",2);p([M()],$.prototype,"lastDefinedBrightness",2);$=p([A("settings-controller")],$);let v=class extends y{constructor(s){super(),this.sampleRate=48e3,this.audioContext=new(window.AudioContext||window.webkitAudioContext)({sampleRate:this.sampleRate}),this.outputNode=this.audioContext.createGain(),this.nextStartTime=0,this.bufferTime=2,this.playbackState="stopped",this.filteredPrompts=new Set,this.connectionError=!0,this.setSessionPrompts=wt(async()=>{const e=Array.from(this.prompts.values()).filter(i=>!this.filteredPrompts.has(i.text)&&i.weight!==0).map(i=>({text:i.text,weight:i.weight}));try{await this.session.setWeightedPrompts({weightedPrompts:e})}catch(i){this.toastMessage.show(i.message),this.pauseAudio()}},200),this.updateSettings=wt(async t=>{await this.session?.setMusicGenerationConfig({musicGenerationConfig:t.detail})},200),this.prompts=s,this.nextPromptId=this.prompts.size,this.outputNode.connect(this.audioContext.destination)}async firstUpdated(){await this.connectToSession(),this.setSessionPrompts()}async connectToSession(){this.session=await ue.live.music.connect({model:me,callbacks:{onmessage:async s=>{if(console.log(`Received message from the server: %s
`),console.log(s),s.setupComplete&&(this.connectionError=!1),s.filteredPrompt&&(this.filteredPrompts=new Set([...this.filteredPrompts,s.filteredPrompt.text]),this.toastMessage.show(s.filteredPrompt.filteredReason)),s.serverContent?.audioChunks!==void 0){if(this.playbackState==="paused"||this.playbackState==="stopped")return;const t=await he(ce(s.serverContent?.audioChunks[0].data),this.audioContext,48e3,2),e=this.audioContext.createBufferSource();if(e.buffer=t,e.connect(this.outputNode),this.nextStartTime===0&&(this.nextStartTime=this.audioContext.currentTime+this.bufferTime,setTimeout(()=>{this.playbackState="playing"},this.bufferTime*1e3)),this.nextStartTime<this.audioContext.currentTime){console.log("under run"),this.playbackState="loading",this.nextStartTime=0;return}e.start(this.nextStartTime),this.nextStartTime+=t.duration}},onerror:s=>{console.log(`Error occurred: %s
`,JSON.stringify(s)),this.connectionError=!0,this.stopAudio(),this.toastMessage.show("Connection error, please restart audio.")},onclose:s=>{console.log("Connection closed."),this.connectionError=!0,this.stopAudio(),this.toastMessage.show("Connection error, please restart audio.")}}})}dispatchPromptsChange(){this.dispatchEvent(new CustomEvent("prompts-changed",{detail:this.prompts}))}handlePromptChanged(s){const{promptId:t,text:e,weight:i}=s.detail,o=this.prompts.get(t);if(!o){console.error("prompt not found",t);return}o.text=e,o.weight=i;const n=new Map(this.prompts);n.set(t,o),this.prompts=n,this.setSessionPrompts(),this.requestUpdate(),this.dispatchPromptsChange()}makeBackground(){const s=o=>Math.min(Math.max(o,0),1),i=[];return[...this.prompts.values()].forEach((o,n)=>{const r=s(o.weight/.5)*.6,c=Math.round(r*255).toString(16).padStart(2,"0"),a=o.weight/2,h=n%4/3,u=Math.floor(n/4)/3,l=`radial-gradient(circle at ${h*100}% ${u*100}%, ${o.color}${c} 0px, ${o.color}00 ${a*100}%)`;i.push(l)}),i.join(", ")}async handlePlayPause(){this.playbackState==="playing"?this.pauseAudio():this.playbackState==="paused"||this.playbackState==="stopped"?(this.connectionError&&(await this.connectToSession(),this.setSessionPrompts()),this.loadAudio()):this.playbackState==="loading"&&this.stopAudio(),console.debug("handlePlayPause")}pauseAudio(){this.session.pause(),this.playbackState="paused",this.outputNode.gain.setValueAtTime(1,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(0,this.audioContext.currentTime+.1),this.nextStartTime=0,this.outputNode=this.audioContext.createGain(),this.outputNode.connect(this.audioContext.destination)}loadAudio(){this.audioContext.resume(),this.session.play(),this.playbackState="loading",this.outputNode.gain.setValueAtTime(0,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(1,this.audioContext.currentTime+.1)}stopAudio(){this.session.stop(),this.playbackState="stopped",this.outputNode.gain.setValueAtTime(0,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(1,this.audioContext.currentTime+.1),this.nextStartTime=0}async handleAddPrompt(){const s=`prompt-${this.nextPromptId++}`,t=[...this.prompts.values()].map(n=>n.color),e={promptId:s,text:"New Prompt",weight:0,color:Nt(t)},i=new Map(this.prompts);i.set(s,e),this.prompts=i,await this.setSessionPrompts(),await this.updateComplete;const o=this.renderRoot.querySelector(`prompt-controller[promptId="${s}"]`);if(o){o.scrollIntoView({behavior:"smooth",block:"nearest",inline:"end"});const n=o.shadowRoot?.querySelector("#text");if(n){n.focus();const r=window.getSelection(),c=document.createRange();c.selectNodeContents(n),r?.removeAllRanges(),r?.addRange(c)}}}handlePromptRemoved(s){s.stopPropagation();const t=s.detail;if(this.prompts.has(t)){this.prompts.delete(t);const e=new Map(this.prompts);this.prompts=e,this.setSessionPrompts(),this.dispatchPromptsChange()}else console.warn(`Attempted to remove non-existent prompt ID: ${t}`)}handlePromptsContainerWheel(s){const t=s.currentTarget;s.deltaX!==0&&(s.preventDefault(),t.scrollLeft+=s.deltaX)}async handleReset(){this.connectionError&&(await this.connectToSession(),this.setSessionPrompts()),this.pauseAudio(),this.session.resetContext(),this.settingsController.resetToDefaults(),this.session?.setMusicGenerationConfig({musicGenerationConfig:{}}),setTimeout(this.loadAudio.bind(this),100)}render(){const s=Rt({backgroundImage:this.makeBackground()});return b`<div id="background" style=${s}></div>
      <div class="prompts-area">
        <div
          id="prompts-container"
          @prompt-removed=${this.handlePromptRemoved}
          @wheel=${this.handlePromptsContainerWheel}>
          ${this.renderPrompts()}
        </div>
        <div class="add-prompt-button-container">
          <add-prompt-button @click=${this.handleAddPrompt}></add-prompt-button>
        </div>
      </div>
      <div id="settings-container">
        <settings-controller
          @settings-changed=${this.updateSettings}></settings-controller>
      </div>
      <div class="playback-container">
        <play-pause-button
          @click=${this.handlePlayPause}
          .playbackState=${this.playbackState}></play-pause-button>
        <reset-button @click=${this.handleReset}></reset-button>
      </div>
      <toast-message></toast-message>`}renderPrompts(){return[...this.prompts.values()].map(s=>b`<prompt-controller
        .promptId=${s.promptId}
        filtered=${this.filteredPrompts.has(s.text)}
        .text=${s.text}
        .weight=${s.weight}
        .color=${s.color}
        @prompt-changed=${this.handlePromptChanged}>
      </prompt-controller>`)}};v.styles=P`
    :host {
      height: 100%;
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      box-sizing: border-box;
      padding: 2vmin;
      position: relative;
      font-size: 1.8vmin;
    }
    #background {
      position: absolute;
      height: 100%;
      width: 100%;
      z-index: -1;
      background: #111;
    }
    .prompts-area {
      display: flex;
      align-items: flex-end;
      justify-content: center;
      flex: 4;
      width: 100%;
      margin-top: 2vmin;
      gap: 2vmin;
    }
    #prompts-container {
      display: flex;
      flex-direction: row;
      align-items: flex-end;
      flex-shrink: 1;
      height: 100%;
      gap: 2vmin;
      margin-left: 10vmin;
      padding: 1vmin;
      overflow-x: auto;
      scrollbar-width: thin;
      scrollbar-color: #666 #1a1a1a;
    }
    #prompts-container::-webkit-scrollbar {
      height: 8px;
    }
    #prompts-container::-webkit-scrollbar-track {
      background: #111;
      border-radius: 4px;
    }
    #prompts-container::-webkit-scrollbar-thumb {
      background-color: #666;
      border-radius: 4px;
    }
    #prompts-container::-webkit-scrollbar-thumb:hover {
      background-color: #777;
    }
    /* Add pseudo-elements for centering while keeping elements visible when scrolling */
    #prompts-container::before,
    #prompts-container::after {
      content: '';
      flex: 1;
      min-width: 0.5vmin;
    }
    .add-prompt-button-container {
      display: flex;
      align-items: flex-end;
      height: 100%;
      flex-shrink: 0;
    }
    #settings-container {
      flex: 1;
      margin: 2vmin 0 1vmin 0;
    }
    .playback-container {
      display: flex;
      justify-content: center;
      align-items: center;
      flex-shrink: 0;
    }
    play-pause-button,
    add-prompt-button,
    reset-button {
      width: 12vmin;
      flex-shrink: 0;
    }
    prompt-controller {
      height: 100%;
      max-height: 80vmin;
      min-width: 14vmin;
      max-width: 16vmin;
      flex: 1;
    }
  `;p([f({type:Object,attribute:!1})],v.prototype,"prompts",2);p([M()],v.prototype,"playbackState",2);p([f({type:Object})],v.prototype,"filteredPrompts",2);p([D("play-pause-button")],v.prototype,"playPauseButton",2);p([D("toast-message")],v.prototype,"toastMessage",2);p([D("settings-controller")],v.prototype,"settingsController",2);v=p([A("prompt-dj")],v);function ge(s){const t=fe(),e=new v(t);s.appendChild(e)}function fe(){const{localStorage:s}=window,t=s.getItem("prompts");if(t)try{const a=JSON.parse(t);return console.log("Loading stored prompts",a),new Map(a.map(h=>[h.promptId,h]))}catch(a){console.error("Failed to parse stored prompts",a)}console.log("No stored prompts, creating prompt presets");const e=Math.min(4,$t.length),i=[...$t].sort(()=>Math.random()-.5),o=[],n=[];for(let a=0;a<e;a++){const h=i[a],u=Nt(n);n.push(u),o.push({promptId:`prompt-${a}`,text:h,weight:0,color:u})}const r=[...o].sort(()=>Math.random()-.5),c=Math.min(2,o.length);for(let a=0;a<c;a++)r[a]&&(r[a].weight=1);return new Map(o.map(a=>[a.promptId,a]))}function be(s){ge(s)}be(document.body);
