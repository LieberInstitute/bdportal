import './header.css';
import { DropdownMenu, DropdownToggle, DropdownItem, UncontrolledDropdown } from 'reactstrap'
import { useEffect, useState, useCallback } from "preact/hooks"
//import {useLocation, Link, useRoute } from 'wouter-preact'
import { APP_BASE_URL, MW_SERVER, COMMIT_HASH, COMMIT_DATE } from '../appcfg'

import { useLoginCtxUpdate } from './RDataCtx';

import imgLogo from '/assets/logo.svg'
import imgBands from '/assets/bands.png'
import imgBandsR from '/assets/bands_r.png'
import imgBrCirc from '/assets/brain_encircled.svg'

import { DlgLogin } from './DlgLogin';
import { DlgConfirm } from './DlgConfirm';
import axios from 'axios'

export const navRoutes = {
  brsel: [1, "Brain Set Builder", ["matrix", "Select"], ["browse", "Browse"]],
  //rna: [2, "Bulk RNAseq", ["sel", "Select"], ["exp", "Explore"], ["rep", "Reports"]],
  rna: [2, "Bulk RNAseq", ["sel", "Select"], ["exp", "Explore"] ] ,
  dnam: [3, "DNA methylation"],
  lrna: [4, "long RNAseq"],
  default: 'brsel'
}

export const navDropDown = [];
// array of [pageId, pageOrd#, pageName, [tabId, tabName], [tabId2, tabName2], ..]
// sorted by order of listing

function navDDsetup() {
  if (navDropDown.length) return
  Object.keys(navRoutes).forEach(k => {
    if (k !== 'default') {
      const kd = navRoutes[k]
      navDropDown.push([k, ...kd])
    }
  })
  navDropDown.sort((a, b) => (a[1] - b[1]))
}

// returns the current hash location (excluding the '#' symbol)
export function currentLoc() {
  //console.log(" currentLoc() called with windows.location", window.location)
  return (window.location.hash.replace("#", "") || "/")
}

function navigate(to) {
  //console.log("~~~~ asked to navigate to:", to)
  window.location.hash = to;
}

export function useHashLoc() {
  const [loc, setLoc] = useState(currentLoc());
  useEffect(() => {
    //initialize other structures
    const handler = () => setLoc(currentLoc());
    // subscribe on hash changes
    window.addEventListener("hashchange", handler);
    return () => window.removeEventListener("hashchange", handler);
  }, []);

  //const navigate = useCallback(to => (window.location.hash = to), []);
  return [loc, navigate];
}

export function currentPageTab() {
  //const loc=window.location.hash.replace("#", "") || "/"
  return parsePageTab(currentLoc())
}

export function parsePageTab(loc) {
  // assume post-hash location:  /page[/tab]
  //console.log("<<<< parsePageTab received loc:",loc);
  //tab can be undefined - check defaults
  if (!loc) return ([navRoutes.default])
  const r = []
  let pt = loc
  while (pt.charAt(0) == '/') pt = pt.substring(1)
  if (pt.length == 0) { r[0] = navRoutes.default; return r }
  //remove any double slashes
  pt = pt.replace('//', '/')
  while (pt.length && pt.charAt(pt.length - 1) == '/') pt = pt.substring(0, pt.length - 1)
  return (pt.split('/'))
}


function ServerStatus( ) {
  const [status, setStatus]=useState('checking status..')
  const [pgstatus, setPgStatus]=useState('...')
  //console.log(" using mw-server: ", MW_SERVER)
  useEffect(() => {

    axios.get(`${MW_SERVER}/ruthere`, { timeout: 1500 }).then((res) => {
        //console.log(res.data);
        setStatus(res.data);
    })
    .catch( err => {
        console.log("TIMEOUT reached!")
        setStatus('not connected')
    })
   axios.get(`${MW_SERVER}/pgplrinit`, { timeout: 10000 }).then((res) => {
      //console.log(res.data);
      setPgStatus(res.data);
    })
  .catch( err => {
      console.log("Postgres TIMEOUT!")
      setPgStatus(':(')
  })

}, [])
  const ok = status==='online' && pgstatus==='pl/r'
  const pending = status==='checking status..' || pgstatus==='...'
  const cls = ok ? 'srv-status ok' : (pending ? 'srv-status pending' : 'srv-status bad')
  const tip = `middleware: ${status}, database: ${pgstatus}, build ${COMMIT_HASH} (${COMMIT_DATE})`
  return (
  <span class={cls} title={tip}><span class="srv-dot"> </span>
    <span class="srv-build allow-select">{COMMIT_HASH}</span>
  </span>)
}


export function Login() {
  const [loginModal, setLoginModal] = useState(false)
  const [logoutAsk, setLogoutAsk] = useState(false)

  function toggleLoginDlg() { setLoginModal(!loginModal) }
  function toggleLogoutAsk() { setLogoutAsk(!logoutAsk) }

  const [auth, setAuth] = useState(['', '']) //user, jwt

  const loginStateUpdate=useLoginCtxUpdate();


  function loginoutDlg() {
    //return true; // Change of plans, Login is disabled for now!
    if (!auth[1]) {//no authenticated user
      setLoginModal(true)
    } else { //do you want to logout?
      setLogoutAsk(true)
    }
  }

  function logout() {
    setAuth(['', ''])
    //explicit logout:
    loginStateUpdate('','')
  }

  function onLogin(user, token) {
    //TODO: on login, token could initially the timestamp userlog.date,
    // to be replaced with the actual jwt from userlog.reqtext
    // while checking for only a small time difference (e.g. 10 seconds)

    // token retrieved from userlog.reqtext after login+timestamp validation
    setAuth([user, token])

    loginStateUpdate(user, token) // this calls logAction()
    return true;
   }

  async function checkLogin(user, password) {
    const authres = await axios.post(`${MW_SERVER}/auth`, {
      username: user,
      password: password
    }, { timeout: 10000 })
    const data = authres.data || {}
    if (!data.token) throw new Error('Login response did not include a token.')
    return {
      user: data.signed_user || data.username || user,
      token: data.token
    }
  }

  useEffect(() => {
    setLoginModal(false) //set this to true to ask for login at startup!
  }, []) //run only once!
  //<span style="border:1px solid #ccc;background-color:#eee;font-size:12px;padding:1px 3px;"
  //   onClick={ ()=>checkLogin( user, pass ) } > tst </span>
  return (<>
    <button type="button" className="navlogin" onClick={loginoutDlg}>
      {auth[1] ? auth[0] : "Login"}
    </button>
    <DlgLogin isOpen={loginModal} toggle={toggleLoginDlg} checkLogin={checkLogin}
      onLogin={onLogin} title="Log In" />
    <DlgConfirm isOpen={logoutAsk} toggle={toggleLogoutAsk} onConfirm={logout} title="Logout" />
  </>)
}

export function navigateTo(page, tab) { //subtab? on RnaExplore for example
  //const basePath = APP_BASE_URL
  window.location.hash = `${page}/${tab}`;
}

export function hrefTo(page, tab) {
  const basePath = APP_BASE_URL
  return `${basePath}#/${page}/${tab}`
}

export function Header({ page, tab }) {
  navDDsetup()
  const section = page === 'genotype' || Array.isArray(navRoutes[page]) ? page : navRoutes.default
  const [, title, ...tabs] = navRoutes[section] || [0, 'Genotype request']
  const currentTab = tab || tabs[0]?.[0]
  const guide = `${APP_BASE_URL}bdportal.readme.html${tabs.length ? `#${section}-${currentTab}` : ''}`

  return (
    <header class="navheader noselect">
      <a class="nav-brand" href="https://www.libd.org">
        <img alt="Lieber Institute for Brain Development" src={imgLogo} />
        <span>LIBData Portal</span>
      </a>

      <nav class="nav-sections" aria-label="Portal navigation">
        <UncontrolledDropdown className="ddtsel">
          <DropdownToggle className="navdbtsel" caret>{title}</DropdownToggle>
          <DropdownMenu className="navddlst">
            {navDropDown.map(([id, order, title]) => (
              <DropdownItem key={id} tag="a" href={`${APP_BASE_URL}#/${id}`}
                disabled={order > 2} aria-current={id === section ? 'true' : undefined}>
                {title}
              </DropdownItem>
            ))}
          </DropdownMenu>
        </UncontrolledDropdown>
        {tabs.map(([id, title]) => (
          <a key={id} class="navtab" href={hrefTo(section, id)}
            aria-current={id === currentTab ? 'page' : undefined}>{title}</a>
        ))}
      </nav>

      <div class="nav-right">
        <ServerStatus />
        <a class="nav-guide" href={guide} target="_blank" rel="noreferrer">Guide</a>
        <Login />
        <img alt="" src={imgBrCirc} />
      </div>
    </header>
  )
}
