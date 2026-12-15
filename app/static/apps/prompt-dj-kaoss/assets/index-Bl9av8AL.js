(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))s(i);new MutationObserver(i=>{for(const r of i)if(r.type==="childList")for(const n of r.addedNodes)n.tagName==="LINK"&&n.rel==="modulepreload"&&s(n)}).observe(document,{childList:!0,subtree:!0});function e(i){const r={};return i.integrity&&(r.integrity=i.integrity),i.referrerPolicy&&(r.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?r.credentials="include":i.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function s(i){if(i.ep)return;i.ep=!0;const r=e(i);fetch(i.href,r)}})();/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const H=globalThis,X=H.ShadowRoot&&(H.ShadyCSS===void 0||H.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,Y=Symbol(),it=new WeakMap;let bt=class{constructor(t,e,s){if(this._$cssResult$=!0,s!==Y)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=t,this.t=e}get styleSheet(){let t=this.o;const e=this.t;if(X&&t===void 0){const s=e!==void 0&&e.length===1;s&&(t=it.get(e)),t===void 0&&((this.o=t=new CSSStyleSheet).replaceSync(this.cssText),s&&it.set(e,t))}return t}toString(){return this.cssText}};const It=o=>new bt(typeof o=="string"?o:o+"",void 0,Y),N=(o,...t)=>{const e=o.length===1?o[0]:t.reduce((s,i,r)=>s+(n=>{if(n._$cssResult$===!0)return n.cssText;if(typeof n=="number")return n;throw Error("Value passed to 'css' function must be a 'css' function result: "+n+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(i)+o[r+1],o[0]);return new bt(e,o,Y)},Ot=(o,t)=>{if(X)o.adoptedStyleSheets=t.map(e=>e instanceof CSSStyleSheet?e:e.styleSheet);else for(const e of t){const s=document.createElement("style"),i=H.litNonce;i!==void 0&&s.setAttribute("nonce",i),s.textContent=e.cssText,o.appendChild(s)}},rt=X?o=>o:o=>o instanceof CSSStyleSheet?(t=>{let e="";for(const s of t.cssRules)e+=s.cssText;return It(e)})(o):o;/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const{is:Rt,defineProperty:Ut,getOwnPropertyDescriptor:Nt,getOwnPropertyNames:Lt,getOwnPropertySymbols:Dt,getPrototypeOf:Bt}=Object,q=globalThis,nt=q.trustedTypes,Ht=nt?nt.emptyScript:"",jt=q.reactiveElementPolyfillSupport,T=(o,t)=>o,z={toAttribute(o,t){switch(t){case Boolean:o=o?Ht:null;break;case Object:case Array:o=o==null?o:JSON.stringify(o)}return o},fromAttribute(o,t){let e=o;switch(t){case Boolean:e=o!==null;break;case Number:e=o===null?null:Number(o);break;case Object:case Array:try{e=JSON.parse(o)}catch{e=null}}return e}},Q=(o,t)=>!Rt(o,t),at={attribute:!0,type:String,converter:z,reflect:!1,useDefault:!1,hasChanged:Q};Symbol.metadata??=Symbol("metadata"),q.litPropertyMetadata??=new WeakMap;let _=class extends HTMLElement{static addInitializer(t){this._$Ei(),(this.l??=[]).push(t)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(t,e=at){if(e.state&&(e.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(t)&&((e=Object.create(e)).wrapped=!0),this.elementProperties.set(t,e),!e.noAccessor){const s=Symbol(),i=this.getPropertyDescriptor(t,s,e);i!==void 0&&Ut(this.prototype,t,i)}}static getPropertyDescriptor(t,e,s){const{get:i,set:r}=Nt(this.prototype,t)??{get(){return this[e]},set(n){this[e]=n}};return{get:i,set(n){const c=i?.call(this);r?.call(this,n),this.requestUpdate(t,c,s)},configurable:!0,enumerable:!0}}static getPropertyOptions(t){return this.elementProperties.get(t)??at}static _$Ei(){if(this.hasOwnProperty(T("elementProperties")))return;const t=Bt(this);t.finalize(),t.l!==void 0&&(this.l=[...t.l]),this.elementProperties=new Map(t.elementProperties)}static finalize(){if(this.hasOwnProperty(T("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(T("properties"))){const e=this.properties,s=[...Lt(e),...Dt(e)];for(const i of s)this.createProperty(i,e[i])}const t=this[Symbol.metadata];if(t!==null){const e=litPropertyMetadata.get(t);if(e!==void 0)for(const[s,i]of e)this.elementProperties.set(s,i)}this._$Eh=new Map;for(const[e,s]of this.elementProperties){const i=this._$Eu(e,s);i!==void 0&&this._$Eh.set(i,e)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(t){const e=[];if(Array.isArray(t)){const s=new Set(t.flat(1/0).reverse());for(const i of s)e.unshift(rt(i))}else t!==void 0&&e.push(rt(t));return e}static _$Eu(t,e){const s=e.attribute;return s===!1?void 0:typeof s=="string"?s:typeof t=="string"?t.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(t=>this.enableUpdating=t),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(t=>t(this))}addController(t){(this._$EO??=new Set).add(t),this.renderRoot!==void 0&&this.isConnected&&t.hostConnected?.()}removeController(t){this._$EO?.delete(t)}_$E_(){const t=new Map,e=this.constructor.elementProperties;for(const s of e.keys())this.hasOwnProperty(s)&&(t.set(s,this[s]),delete this[s]);t.size>0&&(this._$Ep=t)}createRenderRoot(){const t=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return Ot(t,this.constructor.elementStyles),t}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(t=>t.hostConnected?.())}enableUpdating(t){}disconnectedCallback(){this._$EO?.forEach(t=>t.hostDisconnected?.())}attributeChangedCallback(t,e,s){this._$AK(t,s)}_$ET(t,e){const s=this.constructor.elementProperties.get(t),i=this.constructor._$Eu(t,s);if(i!==void 0&&s.reflect===!0){const r=(s.converter?.toAttribute!==void 0?s.converter:z).toAttribute(e,s.type);this._$Em=t,r==null?this.removeAttribute(i):this.setAttribute(i,r),this._$Em=null}}_$AK(t,e){const s=this.constructor,i=s._$Eh.get(t);if(i!==void 0&&this._$Em!==i){const r=s.getPropertyOptions(i),n=typeof r.converter=="function"?{fromAttribute:r.converter}:r.converter?.fromAttribute!==void 0?r.converter:z;this._$Em=i,this[i]=n.fromAttribute(e,r.type)??this._$Ej?.get(i)??null,this._$Em=null}}requestUpdate(t,e,s){if(t!==void 0){const i=this.constructor,r=this[t];if(s??=i.getPropertyOptions(t),!((s.hasChanged??Q)(r,e)||s.useDefault&&s.reflect&&r===this._$Ej?.get(t)&&!this.hasAttribute(i._$Eu(t,s))))return;this.C(t,e,s)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(t,e,{useDefault:s,reflect:i,wrapped:r},n){s&&!(this._$Ej??=new Map).has(t)&&(this._$Ej.set(t,n??e??this[t]),r!==!0||n!==void 0)||(this._$AL.has(t)||(this.hasUpdated||s||(e=void 0),this._$AL.set(t,e)),i===!0&&this._$Em!==t&&(this._$Eq??=new Set).add(t))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(e){Promise.reject(e)}const t=this.scheduleUpdate();return t!=null&&await t,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(const[i,r]of this._$Ep)this[i]=r;this._$Ep=void 0}const s=this.constructor.elementProperties;if(s.size>0)for(const[i,r]of s){const{wrapped:n}=r,c=this[i];n!==!0||this._$AL.has(i)||c===void 0||this.C(i,void 0,r,c)}}let t=!1;const e=this._$AL;try{t=this.shouldUpdate(e),t?(this.willUpdate(e),this._$EO?.forEach(s=>s.hostUpdate?.()),this.update(e)):this._$EM()}catch(s){throw t=!1,this._$EM(),s}t&&this._$AE(e)}willUpdate(t){}_$AE(t){this._$EO?.forEach(e=>e.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(t)),this.updated(t)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(t){return!0}update(t){this._$Eq&&=this._$Eq.forEach(e=>this._$ET(e,this[e])),this._$EM()}updated(t){}firstUpdated(t){}};_.elementStyles=[],_.shadowRootOptions={mode:"open"},_[T("elementProperties")]=new Map,_[T("finalized")]=new Map,jt?.({ReactiveElement:_}),(q.reactiveElementVersions??=[]).push("2.1.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const tt=globalThis,F=tt.trustedTypes,lt=F?F.createPolicy("lit-html",{createHTML:o=>o}):void 0,$t="$lit$",y=`lit$${Math.random().toFixed(9).slice(2)}$`,wt="?"+y,zt=`<${wt}>`,v=document,I=()=>v.createComment(""),O=o=>o===null||typeof o!="object"&&typeof o!="function",et=Array.isArray,Ft=o=>et(o)||typeof o?.[Symbol.iterator]=="function",J=`[ 	
\f\r]`,E=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,ct=/-->/g,ht=/>/g,w=RegExp(`>|${J}(?:([^\\s"'>=/]+)(${J}*=${J}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),pt=/'/g,dt=/"/g,Pt=/^(?:script|style|textarea|title)$/i,vt=o=>(t,...e)=>({_$litType$:o,strings:t,values:e}),x=vt(1),j=vt(2),$=Symbol.for("lit-noChange"),f=Symbol.for("lit-nothing"),ut=new WeakMap,P=v.createTreeWalker(v,129);function At(o,t){if(!et(o)||!o.hasOwnProperty("raw"))throw Error("invalid template strings array");return lt!==void 0?lt.createHTML(t):t}const Vt=(o,t)=>{const e=o.length-1,s=[];let i,r=t===2?"<svg>":t===3?"<math>":"",n=E;for(let c=0;c<e;c++){const a=o[c];let h,d,l=-1,p=0;for(;p<a.length&&(n.lastIndex=p,d=n.exec(a),d!==null);)p=n.lastIndex,n===E?d[1]==="!--"?n=ct:d[1]!==void 0?n=ht:d[2]!==void 0?(Pt.test(d[2])&&(i=RegExp("</"+d[2],"g")),n=w):d[3]!==void 0&&(n=w):n===w?d[0]===">"?(n=i??E,l=-1):d[1]===void 0?l=-2:(l=n.lastIndex-d[2].length,h=d[1],n=d[3]===void 0?w:d[3]==='"'?dt:pt):n===dt||n===pt?n=w:n===ct||n===ht?n=E:(n=w,i=void 0);const u=n===w&&o[c+1].startsWith("/>")?" ":"";r+=n===E?a+zt:l>=0?(s.push(h),a.slice(0,l)+$t+a.slice(l)+y+u):a+y+(l===-2?c:u)}return[At(o,r+(o[e]||"<?>")+(t===2?"</svg>":t===3?"</math>":"")),s]};class R{constructor({strings:t,_$litType$:e},s){let i;this.parts=[];let r=0,n=0;const c=t.length-1,a=this.parts,[h,d]=Vt(t,e);if(this.el=R.createElement(h,s),P.currentNode=this.el.content,e===2||e===3){const l=this.el.content.firstChild;l.replaceWith(...l.childNodes)}for(;(i=P.nextNode())!==null&&a.length<c;){if(i.nodeType===1){if(i.hasAttributes())for(const l of i.getAttributeNames())if(l.endsWith($t)){const p=d[n++],u=i.getAttribute(l).split(y),B=/([.?@])?(.*)/.exec(p);a.push({type:1,index:r,name:B[2],strings:u,ctor:B[1]==="."?qt:B[1]==="?"?Kt:B[1]==="@"?Gt:K}),i.removeAttribute(l)}else l.startsWith(y)&&(a.push({type:6,index:r}),i.removeAttribute(l));if(Pt.test(i.tagName)){const l=i.textContent.split(y),p=l.length-1;if(p>0){i.textContent=F?F.emptyScript:"";for(let u=0;u<p;u++)i.append(l[u],I()),P.nextNode(),a.push({type:2,index:++r});i.append(l[p],I())}}}else if(i.nodeType===8)if(i.data===wt)a.push({type:2,index:r});else{let l=-1;for(;(l=i.data.indexOf(y,l+1))!==-1;)a.push({type:7,index:r}),l+=y.length-1}r++}}static createElement(t,e){const s=v.createElement("template");return s.innerHTML=t,s}}function S(o,t,e=o,s){if(t===$)return t;let i=s!==void 0?e._$Co?.[s]:e._$Cl;const r=O(t)?void 0:t._$litDirective$;return i?.constructor!==r&&(i?._$AO?.(!1),r===void 0?i=void 0:(i=new r(o),i._$AT(o,e,s)),s!==void 0?(e._$Co??=[])[s]=i:e._$Cl=i),i!==void 0&&(t=S(o,i._$AS(o,t.values),i,s)),t}class Wt{constructor(t,e){this._$AV=[],this._$AN=void 0,this._$AD=t,this._$AM=e}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(t){const{el:{content:e},parts:s}=this._$AD,i=(t?.creationScope??v).importNode(e,!0);P.currentNode=i;let r=P.nextNode(),n=0,c=0,a=s[0];for(;a!==void 0;){if(n===a.index){let h;a.type===2?h=new L(r,r.nextSibling,this,t):a.type===1?h=new a.ctor(r,a.name,a.strings,this,t):a.type===6&&(h=new Jt(r,this,t)),this._$AV.push(h),a=s[++c]}n!==a?.index&&(r=P.nextNode(),n++)}return P.currentNode=v,i}p(t){let e=0;for(const s of this._$AV)s!==void 0&&(s.strings!==void 0?(s._$AI(t,s,e),e+=s.strings.length-2):s._$AI(t[e])),e++}}class L{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(t,e,s,i){this.type=2,this._$AH=f,this._$AN=void 0,this._$AA=t,this._$AB=e,this._$AM=s,this.options=i,this._$Cv=i?.isConnected??!0}get parentNode(){let t=this._$AA.parentNode;const e=this._$AM;return e!==void 0&&t?.nodeType===11&&(t=e.parentNode),t}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(t,e=this){t=S(this,t,e),O(t)?t===f||t==null||t===""?(this._$AH!==f&&this._$AR(),this._$AH=f):t!==this._$AH&&t!==$&&this._(t):t._$litType$!==void 0?this.$(t):t.nodeType!==void 0?this.T(t):Ft(t)?this.k(t):this._(t)}O(t){return this._$AA.parentNode.insertBefore(t,this._$AB)}T(t){this._$AH!==t&&(this._$AR(),this._$AH=this.O(t))}_(t){this._$AH!==f&&O(this._$AH)?this._$AA.nextSibling.data=t:this.T(v.createTextNode(t)),this._$AH=t}$(t){const{values:e,_$litType$:s}=t,i=typeof s=="number"?this._$AC(t):(s.el===void 0&&(s.el=R.createElement(At(s.h,s.h[0]),this.options)),s);if(this._$AH?._$AD===i)this._$AH.p(e);else{const r=new Wt(i,this),n=r.u(this.options);r.p(e),this.T(n),this._$AH=r}}_$AC(t){let e=ut.get(t.strings);return e===void 0&&ut.set(t.strings,e=new R(t)),e}k(t){et(this._$AH)||(this._$AH=[],this._$AR());const e=this._$AH;let s,i=0;for(const r of t)i===e.length?e.push(s=new L(this.O(I()),this.O(I()),this,this.options)):s=e[i],s._$AI(r),i++;i<e.length&&(this._$AR(s&&s._$AB.nextSibling,i),e.length=i)}_$AR(t=this._$AA.nextSibling,e){for(this._$AP?.(!1,!0,e);t&&t!==this._$AB;){const s=t.nextSibling;t.remove(),t=s}}setConnected(t){this._$AM===void 0&&(this._$Cv=t,this._$AP?.(t))}}class K{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(t,e,s,i,r){this.type=1,this._$AH=f,this._$AN=void 0,this.element=t,this.name=e,this._$AM=i,this.options=r,s.length>2||s[0]!==""||s[1]!==""?(this._$AH=Array(s.length-1).fill(new String),this.strings=s):this._$AH=f}_$AI(t,e=this,s,i){const r=this.strings;let n=!1;if(r===void 0)t=S(this,t,e,0),n=!O(t)||t!==this._$AH&&t!==$,n&&(this._$AH=t);else{const c=t;let a,h;for(t=r[0],a=0;a<r.length-1;a++)h=S(this,c[s+a],e,a),h===$&&(h=this._$AH[a]),n||=!O(h)||h!==this._$AH[a],h===f?t=f:t!==f&&(t+=(h??"")+r[a+1]),this._$AH[a]=h}n&&!i&&this.j(t)}j(t){t===f?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,t??"")}}class qt extends K{constructor(){super(...arguments),this.type=3}j(t){this.element[this.name]=t===f?void 0:t}}class Kt extends K{constructor(){super(...arguments),this.type=4}j(t){this.element.toggleAttribute(this.name,!!t&&t!==f)}}class Gt extends K{constructor(t,e,s,i,r){super(t,e,s,i,r),this.type=5}_$AI(t,e=this){if((t=S(this,t,e,0)??f)===$)return;const s=this._$AH,i=t===f&&s!==f||t.capture!==s.capture||t.once!==s.once||t.passive!==s.passive,r=t!==f&&(s===f||i);i&&this.element.removeEventListener(this.name,this,s),r&&this.element.addEventListener(this.name,this,t),this._$AH=t}handleEvent(t){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,t):this._$AH.handleEvent(t)}}class Jt{constructor(t,e,s){this.element=t,this.type=6,this._$AN=void 0,this._$AM=e,this.options=s}get _$AU(){return this._$AM._$AU}_$AI(t){S(this,t)}}const Zt=tt.litHtmlPolyfillSupport;Zt?.(R,L),(tt.litHtmlVersions??=[]).push("3.3.0");const Xt=(o,t,e)=>{const s=e?.renderBefore??t;let i=s._$litPart$;if(i===void 0){const r=e?.renderBefore??null;s._$litPart$=i=new L(t.insertBefore(I(),r),r,void 0,e??{})}return i._$AI(o),i};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const st=globalThis;let b=class extends _{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){const t=super.createRenderRoot();return this.renderOptions.renderBefore??=t.firstChild,t}update(t){const e=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(t),this._$Do=Xt(e,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return $}};b._$litElement$=!0,b.finalized=!0,st.litElementHydrateSupport?.({LitElement:b});const Yt=st.litElementPolyfillSupport;Yt?.({LitElement:b});(st.litElementVersions??=[]).push("4.2.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const G=o=>(t,e)=>{e!==void 0?e.addInitializer(()=>{customElements.define(o,t)}):customElements.define(o,t)};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Qt={attribute:!0,type:String,converter:z,reflect:!1,hasChanged:Q},te=(o=Qt,t,e)=>{const{kind:s,metadata:i}=e;let r=globalThis.litPropertyMetadata.get(i);if(r===void 0&&globalThis.litPropertyMetadata.set(i,r=new Map),s==="setter"&&((o=Object.create(o)).wrapped=!0),r.set(e.name,o),s==="accessor"){const{name:n}=e;return{set(c){const a=t.get.call(this);t.set.call(this,c),this.requestUpdate(n,a,o)},init(c){return c!==void 0&&this.C(n,void 0,o,c),c}}}if(s==="setter"){const{name:n}=e;return function(c){const a=this[n];t.call(this,c),this.requestUpdate(n,a,o)}}throw Error("Unsupported decorator location: "+s)};function C(o){return(t,e)=>typeof e=="object"?te(o,t,e):((s,i,r)=>{const n=i.hasOwnProperty(r);return i.constructor.createProperty(r,s),n?Object.getOwnPropertyDescriptor(i,r):void 0})(o,t,e)}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function D(o){return C({...o,state:!0,attribute:!1})}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const ee=(o,t,e)=>(e.configurable=!0,e.enumerable=!0,Reflect.decorate&&typeof t!="object"&&Object.defineProperty(o,t,e),e);/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function ot(o,t){return(e,s,i)=>{const r=n=>n.renderRoot?.querySelector(o)??null;return ee(e,s,{get(){return r(this)}})}}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const _t={ATTRIBUTE:1},xt=o=>(...t)=>({_$litDirective$:o,values:t});let St=class{constructor(t){}get _$AU(){return this._$AM._$AU}_$AT(t,e,s){this._$Ct=t,this._$AM=e,this._$Ci=s}_$AS(t,e){return this.update(t,e)}update(t,e){return this.render(...e)}};/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const kt="important",se=" !"+kt,Ct=xt(class extends St{constructor(o){if(super(o),o.type!==_t.ATTRIBUTE||o.name!=="style"||o.strings?.length>2)throw Error("The `styleMap` directive must be used in the `style` attribute and must be the only part in the attribute.")}render(o){return Object.keys(o).reduce((t,e)=>{const s=o[e];return s==null?t:t+`${e=e.includes("-")?e:e.replace(/(?:^(webkit|moz|ms|o)|)(?=[A-Z])/g,"-$&").toLowerCase()}:${s};`},"")}update(o,[t]){const{style:e}=o.element;if(this.ft===void 0)return this.ft=new Set(Object.keys(t)),this.render(t);for(const s of this.ft)t[s]==null&&(this.ft.delete(s),s.includes("-")?e.removeProperty(s):e[s]=null);for(const s in t){const i=t[s];if(i!=null){this.ft.add(s);const r=typeof i=="string"&&i.endsWith(se);s.includes("-")||r?e.setProperty(s,r?i.slice(0,-11):i,r?kt:""):e[s]=i}}return $}});/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const oe=xt(class extends St{constructor(o){if(super(o),o.type!==_t.ATTRIBUTE||o.name!=="class"||o.strings?.length>2)throw Error("`classMap()` can only be used in the `class` attribute and must be the only part in the attribute.")}render(o){return" "+Object.keys(o).filter(t=>o[t]).join(" ")+" "}update(o,[t]){if(this.st===void 0){this.st=new Set,o.strings!==void 0&&(this.nt=new Set(o.strings.join(" ").split(/\s/).filter(s=>s!=="")));for(const s in t)t[s]&&!this.nt?.has(s)&&this.st.add(s);return this.render(t)}const e=o.element.classList;for(const s of this.st)s in t||(e.remove(s),this.st.delete(s));for(const s in t){const i=!!t[s];i===this.st.has(s)||this.nt?.has(s)||(i?(e.add(s),this.st.add(s)):(e.remove(s),this.st.delete(s)))}return $}});/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */class V{get text(){const t=this.serverContent?.modelTurn?.parts;if(!t?.length)return;const e=t.map(s=>typeof s?.text=="string"&&!s?.thought?s.text:"").filter(Boolean);return e.length>0?e.join(""):void 0}get data(){const t=this.serverContent?.modelTurn?.parts;if(!t?.length)return;const e=t.map(s=>s?.inlineData?.data||"").filter(Boolean);return e.length>0?e.join(""):void 0}static fromRaw(t){return Object.assign(new V,t)}}class M{get audioChunk(){return this.serverContent?.audioChunks?.[0]}static fromRaw(t){return Object.assign(new M,t)}}function Et(){try{if(typeof sessionStorage<"u"){let o=sessionStorage.getItem("__ais_cid");return(!o||!/^[a-zA-Z0-9_-]{8,128}$/.test(o))&&(o=typeof crypto<"u"&&typeof crypto.randomUUID=="function"?crypto.randomUUID():Array.from({length:24},()=>Math.floor(Math.random()*16).toString(16)).join(""),sessionStorage.setItem("__ais_cid",o)),o}}catch{}return"anonclient0001"}async function A(o,t){const e=await fetch(o,{method:"POST",headers:{"Content-Type":"application/json","x-client-id":Et()},body:JSON.stringify(t)}),s=await e.json().catch(()=>({}));if(!e.ok)throw new Error(s.error||`Request failed with status ${e.status}`);return s}async function ft(o,t){const e=await fetch(o,{method:"POST",headers:{"Content-Type":"application/json","x-client-id":Et()},body:JSON.stringify(t)});if(!e.ok){const i=await e.json().catch(()=>({}));throw new Error(i.error||`Request failed with status ${e.status}`)}async function*s(){if(!e.body)return;const i=e.body.getReader(),r=new TextDecoder;let n="";for(;;){const{value:c,done:a}=await i.read();if(a)break;n+=r.decode(c,{stream:!0});const h=n.split(`
`);n=h.pop()||"";for(const d of h)d.trim()&&(yield JSON.parse(d))}n.trim()&&(yield JSON.parse(n))}return s()}function mt(){return`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/api/live-ws`}class ie{constructor(t){this.models={generateContent:async e=>await A("/api/generate-content",e),generateContentStream:async e=>await ft("/api/generate-content-stream",e),generateImages:async e=>await A("/api/generate-images",e),generateVideos:async e=>await A("/api/generate-videos",e),embedContent:async e=>await A("/api/embed-content",e)},this.operations={getVideosOperation:async e=>await A("/api/videos-operation",e)},this.chats={create:e=>{const s=Math.random().toString(36).slice(2)+"_"+Date.now().toString(36),{model:i,config:r,history:n}=e||{};return{sendMessage:async c=>await A("/api/chat-message",{sessionId:s,model:i,config:r,history:n,message:c?.message,msgConfig:c?.config}),sendMessageStream:async c=>await ft("/api/chat-stream",{sessionId:s,model:i,config:r,history:n,message:c?.message,msgConfig:c?.config})}}},this.live={connect:e=>new Promise((s,i)=>{const r=new WebSocket(mt());let n=!1,c=!1;const a=[],h=l=>{r.readyState===WebSocket.OPEN&&r.send(JSON.stringify(l))},d={setupComplete:{},sendRealtimeInput:l=>{h({type:"sendRealtimeInput",params:l})},sendClientContent:l=>{h({type:"sendClientContent",params:l})},sendToolResponse:l=>{h({type:"sendToolResponse",params:l})},close:()=>{h({type:"close"}),r.close()},conn:{close:()=>r.close()}};r.onopen=()=>{h({type:"connect_live",model:e?.model,config:e?.config,apiVersion:this.apiVersion})},r.onmessage=l=>{try{const p=JSON.parse(String(l.data));if(p.type==="connected")d.setupComplete=p.setupComplete||{},n=!0,s(d),queueMicrotask(()=>{for(e?.callbacks?.onopen?.(),c=!0;a.length>0;){const u=a.shift();e?.callbacks?.onmessage?.(V.fromRaw(u))}});else if(p.type==="message")c?e?.callbacks?.onmessage?.(V.fromRaw(p.data)):a.push(p.data);else if(p.type==="error"){const u=new Error(p.message||"Live WebSocket error");u.error=u,n||(n=!0,i(u)),e?.callbacks?.onerror?.(u)}else p.type==="close"&&e?.callbacks?.onclose?.({code:p.code||1e3,reason:p.reason||""})}catch(p){console.error("[genaiProxy] Failed to parse WS message:",p)}},r.onerror=l=>{n||(n=!0,i(l)),e?.callbacks?.onerror?.(l)},r.onclose=l=>{n||(n=!0,i(new Error(`WebSocket closed before connect (${l.code})`))),e?.callbacks?.onclose?.(l)}}),music:{connect:e=>new Promise((s,i)=>{const r=new WebSocket(mt());let n=!1,c=!1;const a=[],h=l=>{r.readyState===WebSocket.OPEN&&r.send(JSON.stringify(l))},d={setWeightedPrompts:async l=>{h({type:"setWeightedPrompts",params:l})},setMusicGenerationConfig:async l=>{h({type:"setMusicGenerationConfig",params:l})},play:()=>{h({type:"play"})},pause:()=>{h({type:"pause"})},stop:()=>{h({type:"stop"})},resetContext:()=>{h({type:"resetContext"})},close:()=>{h({type:"close"}),r.close()},conn:{close:()=>r.close()}};r.onopen=()=>{h({type:"connect_music",model:e?.model,apiVersion:this.apiVersion||"v1alpha"})},r.onmessage=l=>{try{const p=JSON.parse(String(l.data));if(p.type==="connected")n=!0,s(d),queueMicrotask(()=>{for(e?.callbacks?.onopen?.(),c=!0,a.some(u=>u?.setupComplete)||e?.callbacks?.onmessage?.(M.fromRaw({setupComplete:{}}));a.length>0;){const u=a.shift();e?.callbacks?.onmessage?.(M.fromRaw(u))}});else if(p.type==="message")c?e?.callbacks?.onmessage?.(M.fromRaw(p.data)):a.push(p.data);else if(p.type==="error"){const u=new Error(p.message||"Live Music WebSocket error");n||(n=!0,i(u)),e?.callbacks?.onerror?.(u)}else p.type==="close"&&e?.callbacks?.onclose?.({code:p.code||1e3,reason:p.reason||""})}catch(p){console.error("[genaiProxy] Failed to parse Music WS message:",p)}},r.onerror=l=>{n||(n=!0,i(l)),e?.callbacks?.onerror?.(l)},r.onclose=l=>{n||(n=!0,i(new Error(`Music WebSocket closed before connect (${l.code})`))),e?.callbacks?.onclose?.(l)}})}},this.apiVersion=t?.apiVersion||t?.httpOptions?.apiVersion}}/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/function re(o){const t=atob(o),e=t.length,s=new Uint8Array(e);for(let i=0;i<e;i++)s[i]=t.charCodeAt(i);return s}async function ne(o,t,e,s){const i=t.createBuffer(s,o.length/2/s,e),r=new Int16Array(o.buffer),n=r.length,c=new Float32Array(n);for(let a=0;a<n;a++)c[a]=r[a]/32768;for(let a=0;a<s;a++){const h=c.filter((d,l)=>l%s===a);i.copyToChannel(h,a)}return i}var ae=Object.defineProperty,le=Object.getOwnPropertyDescriptor,m=(o,t,e,s)=>{for(var i=s>1?void 0:s?le(t,e):t,r=o.length-1,n;r>=0;r--)(n=o[r])&&(i=(s?n(t,e,i):n(i))||i);return s&&i&&ae(t,e,i),i};const ce=new ie({apiKey:"self-hosted",apiVersion:"v1alpha"}),he="lyria-realtime-exp";function gt(o,t){let e=-1/0,s;return(...i)=>{const r=Date.now();return r-e>=t&&(s=o(...i),e=r),s}}const yt=[{color:"#ff25f6",text:"Drum and Bass"},{color:"#d8ff3e",text:"Punchy Kick"},{color:"#5200ff",text:"Chillwave"},{color:"#3dffab",text:"Chiptune"},{color:"#ffdd28",text:"Dubstep"},{color:"#9900ff",text:"Lush Strings"},{color:"#2af6de",text:"Post Punk"},{color:"#ffdd28",text:"Shoegaze"},{color:"#2af6de",text:"Funk"},{color:"#9900ff",text:"Bossa Nova"},{color:"#d8ff3e",text:"Sparkling Arpeggios"},{color:"#d9b2ff",text:"Staccato Rhythms"},{color:"#ff25f6",text:"K Pop"},{color:"#d8ff3e",text:"Neo Soul"},{color:"#5200ff",text:"Trip Hop"},{color:"#d9b2ff",text:"Thrash"}];let U=class extends b{constructor(){super(...arguments),this.message="",this.showing=!1}render(){return x`<div class=${oe({showing:this.showing,toast:!0})}>
      <div class="message">${this.message}</div>
      <button @click=${this.hide}>✕</button>
    </div>`}show(o){this.showing=!0,this.message=o}hide(){this.showing=!1}};U.styles=N`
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
      z-index: 1000;
    }
    button {
      border-radius: 100px;
      aspect-ratio: 1;
      border: none;
      color: #000;
      background-color: #fff;
      cursor: pointer;
    }
    .toast:not(.showing) {
      transition-duration: 1s;
      transform: translate(-50%, -200%);
    }
  `;m([C({type:String})],U.prototype,"message",2);m([C({type:Boolean})],U.prototype,"showing",2);U=m([G("toast-message")],U);let k=class extends b{constructor(){super(...arguments),this.prompts=[],this.puckPosition={x:.5,y:.5},this.isPulsing=!1,this.isDragging=!1,this.pulseStartTime=0,this.currentPuckBaseColor="rgba(255, 255, 255, 0.95)",this.animatePulseBound=this.animatePulse.bind(this)}firstUpdated(){this.updateWeights(this.puckPosition.x,this.puckPosition.y,!0)}resetPuckAndDispatch(){this.puckPosition={x:.5,y:.5},this.updateWeights(this.puckPosition.x,this.puckPosition.y,!0),this.requestUpdate()}handlePointerDown(o){o.pointerType==="mouse"&&o.button!==0||(this.isDragging=!0,document.body.classList.add("dragging"),o.target.setPointerCapture(o.pointerId),this.updatePuckPosition(o))}handlePointerMove(o){this.isDragging&&this.updatePuckPosition(o)}handlePointerUp(o){this.isDragging&&(this.isDragging=!1,document.body.classList.remove("dragging"),o.target.releasePointerCapture(o.pointerId))}updatePuckPosition(o){const t=this.getBoundingClientRect();if(t.width===0||t.height===0){console.warn("KaossPad dimensions are zero.",t);return}const e=Math.max(0,Math.min(1,(o.clientX-t.left)/t.width)),s=Math.max(0,Math.min(1,(o.clientY-t.top)/t.height));this.puckPosition={x:e,y:s},this.updateWeights(e,s)}updateWeights(o,t,e=!1){if(!this.prompts||this.prompts.length!==4)return;const s=[(1-o)*(1-t),o*(1-t),(1-o)*t,o*t],i=this.prompts.map((n,c)=>({...n,weight:s[c]*2})),r=e?"kaoss-initial-prompts-update":"kaoss-prompts-update";this.dispatchEvent(new CustomEvent(r,{detail:i,bubbles:!0,composed:!0}))}updatePuckStyle(o){const t=this.shadowRoot?.getElementById("puck");t&&(o.backgroundColor&&typeof o.backgroundColor=="string"&&(this.currentPuckBaseColor=o.backgroundColor),this.isPulsing||Object.assign(t.style,o))}parseRgba(o){if(!o)return null;const t=o.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);return t?{r:parseInt(t[1],10),g:parseInt(t[2],10),b:parseInt(t[3],10),a:t[4]!==void 0?parseFloat(t[4]):1}:null}triggerPuckPulse(){this.pulseTimeoutId&&clearTimeout(this.pulseTimeoutId),this.pulseAnimationId&&cancelAnimationFrame(this.pulseAnimationId),this.isPulsing=!0,this.pulseStartTime=performance.now(),this.pulseAnimationId=requestAnimationFrame(this.animatePulseBound),this.pulseTimeoutId=window.setTimeout(()=>this.stopPuckPulse(),4e3)}animatePulse(){if(!this.isPulsing)return;const o=this.shadowRoot?.getElementById("puck");if(!o)return;const t=performance.now()-this.pulseStartTime,e=(1-Math.cos(t/2e3*4*Math.PI))/2,s=this.parseRgba(this.currentPuckBaseColor),i=s?s.a:.95,r={r:255,g:255,b:255};if(s){const n=Math.round(s.r+(r.r-s.r)*e),c=Math.round(s.g+(r.g-s.g)*e),a=Math.round(s.b+(r.b-s.b)*e);o.style.backgroundColor=`rgba(${n}, ${c}, ${a}, ${i})`}else{const n=Math.round(200+55*e);o.style.backgroundColor=`rgba(${n}, ${n}, ${n}, ${i})`}this.pulseAnimationId=requestAnimationFrame(this.animatePulseBound)}stopPuckPulse(){this.isPulsing=!1,this.pulseAnimationId&&cancelAnimationFrame(this.pulseAnimationId),this.pulseAnimationId=void 0,this.pulseTimeoutId&&clearTimeout(this.pulseTimeoutId),this.pulseTimeoutId=void 0;const o=this.shadowRoot?.getElementById("puck");o&&(o.style.backgroundColor=this.currentPuckBaseColor)}render(){const o=Ct({left:`${this.puckPosition.x*100}%`,top:`${this.puckPosition.y*100}%`});return x`
      <div 
        class="interaction-area"
        @pointerdown=${this.handlePointerDown}
        @pointermove=${this.handlePointerMove}
        @pointerup=${this.handlePointerUp}
      >
        <div id="puck" style=${o}></div>
      </div>
    `}};k.styles=N`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      position: relative;
      cursor: crosshair;
      background-color: rgba(250,250,250,0.1);
      border-radius: 10px;
      box-shadow: inset 0 0 10px rgba(0,0,0,0.2);
      touch-action: none; /* Prevent scrolling on touch devices */
    }
    .interaction-area {
      width: 100%;
      height: 100%;
      display: block; 
      position: relative; 
    }
    #puck {
      position: absolute;
      width: 24px; 
      height: 24px;
      background-color: rgba(255, 255, 255, 0.95); /* Default puck color */
      border-radius: 50%;
      border: 2px solid rgba(0,0,0,0.7);
      transform: translate(-50%, -50%); 
      pointer-events: none;
      box-shadow: 0 0 12px rgba(255,255,255,0.8);
      /* transition: background-color 0.05s; Removed for smoother animation pulse */
    }
  `;m([C({type:Array})],k.prototype,"prompts",2);m([D()],k.prototype,"puckPosition",2);m([D()],k.prototype,"isPulsing",2);k=m([G("kaoss-pad")],k);class Tt extends b{static{this.styles=N`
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
  `}renderIcon(){return j``}renderSVG(){return x` <svg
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
    </svg>`}render(){return x`${this.renderSVG()}<div class="hitbox"></div>`}}let W=class extends Tt{constructor(){super(...arguments),this.playbackState="stopped"}renderPause(){return j`<path
      d="M75.0037 69V39H83.7537V69H75.0037ZM56.2537 69V39H65.0037V69H56.2537Z"
      fill="#FEFEFE"
    />`}renderPlay(){return j`<path d="M60 71.5V36.5L87.5 54L60 71.5Z" fill="#FEFEFE" />`}renderLoading(){return j`<path shape-rendering="crispEdges" class="loader" d="M70,74.2L70,74.2c-10.7,0-19.5-8.7-19.5-19.5l0,0c0-10.7,8.7-19.5,19.5-19.5
            l0,0c10.7,0,19.5,8.7,19.5,19.5l0,0"/>`}renderIcon(){return this.playbackState==="playing"?this.renderPause():this.playbackState==="loading"?this.renderLoading():this.renderPlay()}};W.styles=[Tt.styles,N`
      .loader {
        stroke: #ffffff;
        stroke-width: 3;
        stroke-linecap: round;
        animation: spin linear 1s infinite;
        transform-origin: center;
        transform-box: fill-box;
      }
      @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(359deg); }
      }
    `];m([C({type:String})],W.prototype,"playbackState",2);W=m([G("play-pause-button")],W);class pe{constructor(t){this.node=t.createAnalyser(),this.node.fftSize=32,this.node.smoothingTimeConstant=.3,this.freqData=new Uint8Array(this.node.frequencyBinCount)}getCurrentLevel(){return this.node.getByteFrequencyData(this.freqData),this.freqData.reduce((e,s)=>e+s,0)/this.freqData.length/255}}let g=class extends b{constructor(o){super(),this.playbackState="stopped",this.kaossPromptsArray=[],this.audioContext=new AudioContext({sampleRate:48e3}),this.outputNode=this.audioContext.createGain(),this.nextStartTime=0,this.bufferTime=1.5,this.audioLevel=0,this.filteredPrompts=new Set,this.audioLevelRafId=null,this.connectionError=!0,this.setSessionPrompts=gt(async()=>{if(!this.session||this.connectionError){(this.playbackState==="playing"||this.playbackState==="loading")&&this.session&&(this.pause(),this.toastMessage.show("Connection issue, pausing playback."));return}const t=this.getPromptsToSend();if(t.length===0&&(this.playbackState==="playing"||this.playbackState==="loading")){this.toastMessage.show("All prompts are zero or filtered. Pausing playback."),this.pause();return}if(t.length>0&&(this.playbackState==="playing"||this.playbackState==="loading"||this.playbackState==="paused"))try{await this.session.setWeightedPrompts({weightedPrompts:t})}catch(e){this.toastMessage.show(`Error setting prompts: ${e.message}`),(this.playbackState==="playing"||this.playbackState==="loading")&&this.pause()}},200),this.makeBackground=gt(()=>{const t=c=>Math.min(Math.max(c,0),1),i=[],r=this.kaossPromptsArray;if(r.length!==4)return"";const n=["0% 0%","100% 0%","0% 100%","100% 100%"];return r.forEach((c,a)=>{const h=t(c.weight/2),d=h*.6,l=Math.round(d*255).toString(16).padStart(2,"0"),p=h*80+10,u=`radial-gradient(circle at ${n[a]}, ${c.color}${l} 0%, ${c.color}00 ${p}vmin)`;i.push(u)}),i.join(", ")},30),this.prompts=o,this.kaossPromptsArray=this.getKaossPadPromptsArray(),this.audioAnalyser=new pe(this.audioContext),this.audioAnalyser.node.connect(this.audioContext.destination),this.outputNode.connect(this.audioAnalyser.node),this.updateAudioLevel=this.updateAudioLevel.bind(this)}async connectedCallback(){super.connectedCallback();const o=navigator.userAgent;/android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(o)&&this.toastMessage.show("Please try on a desktop for the best experience."),await this.connectToSession(),this.updateAudioLevel()}disconnectedCallback(){super.disconnectedCallback(),this.audioLevelRafId&&cancelAnimationFrame(this.audioLevelRafId),this.session&&this.session.stop(),this.audioContext.close().catch(console.error)}async connectToSession(){try{this.session=await ce.live.music.connect({model:he,callbacks:{onmessage:async o=>{if(o.setupComplete&&(this.connectionError=!1),o.filteredPrompt&&(this.filteredPrompts=new Set([...this.filteredPrompts,o.filteredPrompt.text]),this.toastMessage.show(`Prompt filtered: ${o.filteredPrompt.text}. Reason: ${o.filteredPrompt.filteredReason}`),this.requestUpdate()),o.serverContent?.audioChunks!==void 0&&o.serverContent.audioChunks.length>0){if(this.playbackState==="paused"||this.playbackState==="stopped")return;const t=await ne(re(o.serverContent.audioChunks[0].data),this.audioContext,48e3,2),e=this.audioContext.createBufferSource();e.buffer=t,e.connect(this.outputNode),this.nextStartTime===0&&(this.nextStartTime=this.audioContext.currentTime+this.bufferTime,setTimeout(()=>{this.playbackState==="loading"&&(this.playbackState="playing")},this.bufferTime*1e3)),this.nextStartTime<this.audioContext.currentTime&&(console.warn("Audio underrun detected. Adjusting start time."),this.playbackState="loading",this.nextStartTime=this.audioContext.currentTime+.1),e.start(this.nextStartTime),this.nextStartTime+=t.duration}},onerror:o=>{console.error("LiveMusicSession error:",o),this.connectionError=!0,this.stop(),this.toastMessage.show("Connection error. Please try restarting audio.")},onclose:o=>{console.log("LiveMusicSession connection closed:",o),(!o.wasClean||o.code!==1e3)&&(this.connectionError=!0,this.playbackState!=="stopped"&&this.stop(),this.toastMessage.show("Connection closed unexpectedly. Please restart audio."))}}}),this.connectionError=!1,this.getPromptsToSend().length>0&&await this.setSessionPrompts()}catch(o){console.error("Failed to connect to LiveMusicSession:",o),this.toastMessage.show(`Failed to connect: ${o.message}`),this.playbackState="stopped",this.connectionError=!0}}getPromptsToSend(){return Array.from(this.prompts.values()).filter(o=>!this.filteredPrompts.has(o.text)&&o.weight>.01).map(o=>({text:o.text,weight:o.weight}))}updateAudioLevel(){if(this.audioLevel=this.audioAnalyser.getCurrentLevel(),this.kaossPadElement){const o=Math.min(1,this.audioLevel*5),t=Math.round(255*o);this.kaossPadElement.updatePuckStyle({backgroundColor:`rgba(${t}, ${255-t}, 100, 0.95)`})}this.audioLevelRafId=requestAnimationFrame(this.updateAudioLevel)}_updateLocalPrompts(o){let t=!1;return o.forEach(e=>{const s=this.prompts.get(e.promptId);s&&Math.abs(s.weight-e.weight)>.001&&(s.weight=e.weight,t=!0)}),t&&(this.prompts=new Map(this.prompts),this.kaossPromptsArray=this.getKaossPadPromptsArray(),this.requestUpdate()),t}handleKaossInitialPrompts(o){this._updateLocalPrompts(o.detail)&&(Z(this.prompts),this.kaossPadElement&&this.kaossPadElement.triggerPuckPulse())}handleKaossPromptsUpdate(o){this._updateLocalPrompts(o.detail)&&(this.setSessionPrompts(),Z(this.prompts),this.kaossPadElement&&this.kaossPadElement.triggerPuckPulse())}handlePromptTextChange(o,t){const s=o.target.value,i=this.prompts.get(t);i&&i.text!==s&&(i.text=s,this.prompts=new Map(this.prompts),this.kaossPromptsArray=this.getKaossPadPromptsArray(),this.setSessionPrompts(),Z(this.prompts),this.requestUpdate("kaossPromptsArray"),this.kaossPadElement&&this.kaossPadElement.triggerPuckPulse())}getPromptPositionClass(o){return o===0?"top-left":o===1?"top-right":o===2?"bottom-left":o===3?"bottom-right":""}pause(){!this.session||this.playbackState==="paused"||this.playbackState==="stopped"||(this.session.pause(),this.playbackState="paused",this.outputNode.gain.setValueAtTime(this.outputNode.gain.value,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(0,this.audioContext.currentTime+.1))}async play(){if((this.connectionError||!this.session)&&(this.toastMessage.show("Connection issue. Attempting to reconnect..."),await this.connectToSession(),this.connectionError||!this.session)){this.toastMessage.show("Reconnect failed. Please check connection or refresh.");return}this.audioContext.state==="suspended"&&await this.audioContext.resume();const o=this.getPromptsToSend();if(o.length===0){this.toastMessage.show("No active prompts. Interact with the pad to play.");return}await this.session.setWeightedPrompts({weightedPrompts:o}),this.session.play(),this.playbackState="loading",this.outputNode.gain.setValueAtTime(0,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(1,this.audioContext.currentTime+.2),this.nextStartTime=0}stop(){this.session&&(this.session.stop(),this.playbackState="stopped",this.outputNode.gain.setValueAtTime(0,this.audioContext.currentTime),this.nextStartTime=0)}async handlePlayPause(){this.playbackState==="playing"||this.playbackState==="loading"?this.pause():await this.play()}resetPrompts(){if(this.prompts=Mt(),this.kaossPromptsArray=this.getKaossPadPromptsArray(),this.filteredPrompts.clear(),this.kaossPadElement)this.kaossPadElement.prompts=this.getKaossPadPromptsArray(),this.kaossPadElement.resetPuckAndDispatch();else{const o=Array.from(this.prompts.values()).map(t=>({...t,weight:1}));this.handleKaossInitialPrompts(new CustomEvent("kaoss-initial-prompts-update",{detail:o}))}this.toastMessage.show("Prompts reset to default.")}getKaossPadPromptsArray(){return Array.from(this.prompts.values())}render(){const o=Ct({backgroundImage:this.makeBackground()});return x`
      <div id="background" style=${o}></div>
      <div id="buttons">
        <button class="control-button" @click=${this.resetPrompts} aria-label="Reset Prompts">Reset</button>
      </div>

      <div id="kaoss-pad-wrapper">
        ${this.kaossPromptsArray.map((t,e)=>x`
          <input
            type="text"
            class="prompt-input ${this.getPromptPositionClass(e)}"
            .value=${t.text}
            style="background-color: ${t.color}22; color: ${t.color}; border-color: ${t.color}aa; --focus-color: ${t.color};"
            @input=${s=>this.handlePromptTextChange(s,t.promptId)}
            aria-label="Prompt for ${this.getPromptPositionClass(e).replace("-"," ")} corner"
          />
        `)}
        <div id="kaoss-pad-container">
          <kaoss-pad 
              .prompts=${this.kaossPromptsArray}
              @kaoss-initial-prompts-update=${this.handleKaossInitialPrompts}
              @kaoss-prompts-update=${this.handleKaossPromptsUpdate}
          ></kaoss-pad>
        </div>
      </div>

      <play-pause-button 
        .playbackState=${this.playbackState} 
        @click=${this.handlePlayPause}
        aria-label=${this.playbackState==="playing"||this.playbackState==="loading"?"Pause music":"Play music"}
      ></play-pause-button>
      <toast-message></toast-message>
    `}};g.styles=N`
    :host {
      height: 100%;
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center; 
      align-items: center; 
      box-sizing: border-box;
      position: relative;
      overflow: hidden;
      padding: 20px; 
    }
    #background {
      will-change: background-image;
      position: absolute;
      top:0; left:0; right:0; bottom:0;
      height: 100%;
      width: 100%;
      z-index: -1;
      background: #111; 
      transition: background-image 0.1s linear; 
    }
    #kaoss-pad-wrapper {
      position: relative;
      padding: 40px 60px; /* Space for inputs around the pad */
      box-sizing: border-box;
      display: flex;
      justify-content: center;
      align-items: center;
      margin-bottom: 2vmin; /* Space before play button */
    }
    #kaoss-pad-container {
      width: 70vmin; 
      height: 50vmin; 
      max-width: 700px; 
      max-height: 500px; 
      display: flex; 
      border-radius: 10px; 
      box-shadow: 0 10px 30px rgba(0,0,0,0.3); 
    }
    kaoss-pad {
      flex-grow: 1; 
    }
    .prompt-input {
      position: absolute;
      width: 140px; 
      font-family: inherit;
      border: 1px solid; /* Color set by style attribute */
      border-radius: 6px;
      padding: 8px 10px;
      font-size: calc(0.8vmin + 7px);
      text-align: center;
      box-sizing: border-box;
      outline: none;
      transition: box-shadow 0.2s, border-color 0.2s, background-color 0.2s, color 0.2s;
      z-index: 5;
      -webkit-font-smoothing: antialiased;
      font-weight: 500;
    }
    .prompt-input:focus {
      border-color: var(--focus-color, #fff);
      box-shadow: 0 0 8px var(--focus-color, #fff);
    }
    .prompt-input.top-left { top: 0px; left: 0px; }
    .prompt-input.top-right { top: 0px; right: 0px; }
    .prompt-input.bottom-left { bottom: 0px; left: 0px; }
    .prompt-input.bottom-right { bottom: 0px; right: 0px; }

    play-pause-button {
      width: 15vmin;
      max-width: 100px; 
      min-width: 70px; 
    }
    #buttons { 
      position: absolute;
      top: 20px; 
      left: 20px; 
      padding: 5px;
      display: flex;
      gap: 10px;
      z-index: 10; 
    }
    button.control-button { 
      font-family: inherit;
      font-weight: 500;
      cursor: pointer;
      color: #fff;
      background: rgba(255,255,255,0.1); 
      border: 1px solid rgba(255,255,255,0.3);
      border-radius: 6px; 
      user-select: none;
      padding: 8px 15px; 
      transition: background-color 0.2s, color 0.2s, transform 0.1s;
      -webkit-font-smoothing: antialiased;
    }
    button.control-button:hover {
      background: rgba(255,255,255,0.2);
      border-color: rgba(255,255,255,0.5);
    }
    button.control-button:active {
        transform: scale(0.95);
    }
  `;m([D()],g.prototype,"playbackState",2);m([D()],g.prototype,"kaossPromptsArray",2);m([D()],g.prototype,"audioLevel",2);m([C({type:Object})],g.prototype,"filteredPrompts",2);m([ot("play-pause-button")],g.prototype,"playPauseButton",2);m([ot("toast-message")],g.prototype,"toastMessage",2);m([ot("kaoss-pad")],g.prototype,"kaossPadElement",2);g=m([G("prompt-dj-kaoss")],g);async function de(o){const t=ue(),e=new g(t);o.appendChild(e)}function ue(){const{localStorage:o}=window,t=o.getItem("prompts");if(t)try{const e=JSON.parse(t);if(Array.isArray(e)&&e.length===4){const s=new Map;let i=!0;const r=["kaoss-0","kaoss-1","kaoss-2","kaoss-3"];if(e.forEach((n,c)=>{typeof n.promptId=="string"&&n.promptId===r[c]&&typeof n.text=="string"&&typeof n.weight=="number"&&typeof n.color=="string"?s.set(n.promptId,n):(i=!1,console.warn(`Stored prompt at index ${c} or its ID ${n.promptId} is invalid. Expected ${r[c]}`))}),i&&s.size===4)return console.log("Loading stored Kaoss prompts",s),s;console.warn("Stored prompts format invalid, incomplete, or IDs mismatched, using defaults.")}else console.warn("Stored prompts not an array of 4, using defaults.")}catch(e){console.error("Failed to parse stored prompts, using defaults.",e)}return o.removeItem("prompts"),console.log("Using default Kaoss prompts"),Mt()}function Mt(){const o=new Map,t=4,e=.5;for(let s=0;s<t;s++){const i=`kaoss-${s}`,r=yt[s%yt.length];o.set(i,{promptId:i,text:r.text,weight:e,color:r.color})}return o}function Z(o){const t=[];if(["kaoss-0","kaoss-1","kaoss-2","kaoss-3"].forEach(e=>{const s=o.get(e);s&&t.push(s)}),t.length===4)try{localStorage.setItem("prompts",JSON.stringify(t))}catch(e){console.error("Error saving prompts to localStorage:",e)}else console.error("Attempted to save prompts with incorrect count/IDs.")}de(document.body);
