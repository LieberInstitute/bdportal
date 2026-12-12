const os=require("os");
const express = require('express');
const axios = require('axios')
//const bodyParser = require('body-parser');
// -- no longer needed for express 4.16+
const jwt = require('jsonwebtoken');
const { Pool, Client } = require("pg");
//const http = require('http');
//const bodyParser = require('body-parser');
//const async = require("async");
//const request = require("request");
const fs = require('fs');
const genotype = require('./genotype/api');
const genotypeConfig = require('./genotype/config');
const path = require('path');
const db = require('./db');
//const { emitWarning } = require('process');


// Read in config vars
const config = require('./config.json');

//ATTN: make sure config.json has these properly set and localized
// r_filedir must match the R_FILE_STAGING directory (or a local mounted directory of it)
const dbname = config['dbname'] || 'rse';
let app_port = config['app_port'] || 4095;

//const hostname = process.env.HOSTNAME; //WHY is this undefined?!
const hostname = os.hostname().toLowerCase();
require('dotenv').config(); // .env should have DB_SRV, DB_USER, DB_PASS
//console.log("process.env:", process.env)
if (process.env.DEV_PORT && process.env.DEV_PORT!=app_port) {
  app_port=process.env.DEV_PORT
}
const dbuser = process.env.DB_USER;
const dbpasswd = process.env.DB_PASS;
let auth_srv = process.env.AUTH_SRV || 'https://192.168.77.16:6443'; //where to send the auth request, "/auth" will be appended
let dbserver = process.env.DB_SRV;
let r_filedir='/dbdata/cdb/r_staging'; //default on srv16
let d_filedir='/ssdata/dbdata/h5base'; //default on srv16

if (hostname=="gryzen" || hostname=="glin" || hostname=="gdebsrv") {
    if (!dbserver) dbserver='gdebsrv';
    if (hostname=="gryzen") {
             r_filedir="\\\\gdebsrv\\ssdata\\postgresql\\r_staging\\";
             d_filedir="\\\\gdebsrv\\data1\\postgresql\\h5base\\"
    }
       else if (hostname=="glin") {
           r_filedir="/data/gdebsrv_ssdata/postgresql/r_staging";
           d_filedir="/data/gdebsrv_data1/postgresql/h5base"
       } else { //gdebsrv itself
           r_filedir="/ssdata/postgresql/r_staging";
           d_filedir="/data1/postgresql/h5base";
       }
    if (!process.env.AUTH_SRV) auth_srv= 'http://192.168.2.2:16600'; //no ssl in my LAN tests
} else { //LIBD devel, or server, or aws
  if (!dbserver) dbserver='192.168.77.16';
  if (hostname=="linwks34") {
         if (dbserver=='localhost') {
             r_filedir= '/ssdata/postgresql/r_staging';
             d_filedir='/ssdata/postgresql/h5base';
         }
  } //else { //MUST be on srv16 itself, or aws
    //r_filedir='/dbdata/cdb/r_staging';
    //if (hostname!=='srv16') console.log("WARNING: srv16 assumed, r_filedir set to: ", r_filedir)
  //}
}

r_filedir = process.env.R_FILE_STAGING || r_filedir;
d_filedir = process.env.BDPORTAL_H5BASE || d_filedir;


// AUTH_URL overrides the full endpoint (e.g. http://127.0.0.1:4017/ to reach node_auth on
// loopback without the TLS wrapper on 6443); otherwise "/auth" is appended to AUTH_SRV
const auth_url = process.env.AUTH_URL || `${auth_srv}/auth`;
db.clog(`db ${dbuser}@${dbserver} (${r_filedir}), auth: ${auth_url}`)

const jwt_shh =  process.env.JWTSHH
const localAuthEnabled = process.env.DEV_AUTH !== '0' &&
  process.env.NODE_ENV !== 'production' &&
  !hostname.match(/^srv/) &&
  Boolean(process.env.testUser) &&
  Boolean(process.env.testPass);

const db_creds = {
  user: dbuser,
  host: dbserver,
  database: dbname,
  password: dbpasswd,
  port: 5432,
};

// ------------------ MAIN ENTRY POINT:
const app = express();

db.init(db_creds);

// Connect with a connection pool.
function poolTest() {
  //const now = await pool.query("SELECT NOW()");
  //await pool.end();
  db.query("select id, name from datasets where dtype='rnaseq'", [], (err, res)=>{
     return res;
  });

}

function normalizeLogin(username) {
  let uname = username ? String(username).trim().toLowerCase() : '';
  if (uname.endsWith('@libd.org')) uname = uname.substring(0, uname.length - 9);
  return uname;
}

function userHasAccess(uname) {
  return new Promise((resolve, reject) => {
    db.query("select login from useracc where login=$1", [uname],
      (err, dbrows) => {
        if (err) reject(err);
        else resolve(Array.isArray(dbrows) && dbrows.length > 1);
      });
  });
}

async function requirePortalAccess(token, res, expectedLogin) {
  let login;
  try {
    const signed = jwt.verify(token, jwt_shh);
    login = typeof signed === 'string' ? normalizeLogin(signed) : '';
  } catch {
    login = '';
  }
  if (!login || (expectedLogin !== undefined && expectedLogin !== login)) {
    res.status(403).send('Portal login required.');
    return;
  }

  const localUser = localAuthEnabled && login === normalizeLogin(process.env.testUser);
  try {
    if (localUser || await userHasAccess(login)) return login;
    res.status(403).send('This account does not have access to the portal.');
  } catch (err) {
    console.error('Portal access check failed:', err.message);
    res.status(500).send('Could not check portal access.');
  }
}
// ----------- middleware setup -----
// requests FIRST go through these MIDDLEware app.use() handlers which can transform/parse the request
//      and THEN they arrive at app.get()/app.post() ENDpoint handlers
//      (with the req potentially modified by the app.use() handlers)
// ----------------------------------
// parsers for POST data
// -- bodyParser functionality now built in express 4.16+
// one RNA selection can contain all sequencing IDs in the metadata bundle
app.use(express.json({limit:'1mb'}));
//to allow parsing of url-encoded POST requests (application/x-www-form-urlencoded):
app.use(express.urlencoded({ extended: true }));
//extend : false -- means only strings and arrays are being parsed
//       : true     any encoded (nested) objects can be decoded, more work
// Allow CORS requests
app.use(  (req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
  next();
});

// ----------- routes handling

app.get('/', (req, res) => {
    res.status(400).send('Invalid Request');
});


app.post('/authck', async (req, res) => {
  const username = typeof req.body?.username === 'string' ? normalizeLogin(req.body.username) : '';
  const login = await requirePortalAccess(req.body?.token, res, username);
  if (login) res.send(login);
});

app.post('/auth', async (req, res) => {
  //Bill's request was also passing ca : fs.readFileSync(cafile) as request param
  /* for axios, certificate can be passed as a httpsAgent parameter
     which can be read in advance, before the routing:

    const agent = new https.Agent({ ca: fs.readFileSync("./resource/bundle.crt"),
         rejectUnauthorized: (process.env.NODE_ENV !== 'development')});

    and then add an additional axios.post param :
      axios.post(url, body,
        { httpsAgent : agent } ).then( ... )
  */
  const username = normalizeLogin(req.body.username);
  const password = req.body.password ? String(req.body.password) : '';
  if (!username || !password) {
    res.status(400).json({ code: 'BAD_LOGIN_REQUEST', message: 'Username and password are required.' });
    return;
  }

  if (localAuthEnabled && username === normalizeLogin(process.env.testUser)) {
    if (password !== process.env.testPass) {
      res.status(401).json({ code: 'AUTH_FAILED', message: 'Invalid username or password.' });
      return;
    }
    if (!jwt_shh) {
      res.status(500).json({ code: 'AUTH_CONFIG_ERROR', message: 'Local login is not configured.' });
      return;
    }
    res.status(200).json({
      signed_user: username,
      token: jwt.sign(username, jwt_shh),
      dev: true
    });
    return;
  }

  try {
    const hasAccess = await userHasAccess(username);
    if (!hasAccess) {
      res.status(403).json({
        code: 'NO_PORTAL_ACCESS',
        message: 'This account does not have access to the portal.'
      });
      return;
    }
  } catch (err) {
    console.log(`auth user access check failed for ${username}:`, err.message);
    res.status(500).json({ code: 'ACCESS_CHECK_ERROR', message: 'Could not check portal access.' });
    return;
  }

  try {
    const authres = await axios.post(auth_url, {
      username: username,
      password: password,
    });
    const authdata = authres.data || {};
    if (!authdata.token) {
      res.status(401).json({ code: 'AUTH_FAILED', message: 'Invalid username or password.' });
      return;
    }
    res.status(200).json({
      signed_user: authdata.signed_user || username,
      token: authdata.token
    });
    //log authentication here
    //updateLog(db, username, 'AUTH')
  } catch (err) {
    const status = err.response && err.response.status ? err.response.status : 500;
    // node_auth answers 403 (or 401) for a bad username/password; anything else is a service failure
    const badLogin = status === 401 || status === 403;
    console.log(`auth FAIL in middleware for ${username}:`, err.message);
    res.status(badLogin ? 401 : 502).json({
      code: badLogin ? 'AUTH_FAILED' : 'AUTH_SERVICE_ERROR',
      message: badLogin ? 'Invalid username or password.' : 'Login service is not available right now.'
    });
    //updateLog(db, username, 'AUTHFAIL')
  }
});

function validSamples(samples) {
  return Array.isArray(samples) && samples.length && new Set(samples).size===samples.length &&
    samples.every(id=>typeof id==='string' && /^[A-Za-z0-9_.+-]{1,240}$/.test(id))
}

function validGenes(genes) {
  return Array.isArray(genes) && genes.every(name=>
    typeof name==='string' && /^[A-Za-z0-9_./+-]{1,24}$/.test(name))
}

function requestGenes(genes) {
  if (genes==null || genes==='') return []
  return typeof genes==='string' ? [...new Set(genes.split(',').map(s=>s.trim()))] : null
}

function expressionResult(res) {
  return (err,rows)=>{
    if (!err && rows?.[1]?.[0]) return res.json(rows)
    // expose actionable PL/R validation messages without internal paths or SQL
    const message=err?.detail?.trim().replace(/^Error: /,'') || ''
    if (/^No (gene|transcript|exon|junction) features( of [a-z0-9_. -]+)? match the gene list \([a-z0-9_./+, -]+\)$/i.test(message) ||
        /^Select one dataset for exon or junction exports\.$/.test(message) ||
        /^Some requested gene symbols are missing from the expression store\.$/.test(message) ||
        /^Multiple GENCODE loci for [a-z0-9_./+, -]+\. Plot unique symbols or export individual loci\.$/i.test(message) ||
        /^Some selected samples are no longer available\. Refresh the portal and select again\.$/.test(message))
      return res.status(422).json({message:message.slice(0,500)})
    res.status(500).json({message:'Could not prepare the requested expression data. Please retry.'})
  }
}

app.post('/pgdb/gcheck', (req,res)=>{
  const {genelist,annset='gencode25'}=req.body || {}
  if (!validGenes(genelist) || !genelist.length || typeof annset!=='string' || !/^[a-z0-9.]+$/i.test(annset))
    return res.status(400).json({message:'Enter a list of valid gene symbols.'})
  db.query('select g.id,g.gene_id,g.name,g.type from genes g join ann_dsets a on a.id=g.ann_dset_id '+
    'where a.name ilike $1 and upper(g.name)=any($2) order by g.id',
    [annset+'%',genelist.map(g=>g.toUpperCase())], (err,rows)=>{
      if (err) return res.status(500).json({message:'Could not check the gene list.'})
      res.json(rows)
    })
})

app.post('/pgdb/adl', async (req,res)=>{
  if (!await requirePortalAccess(req.body?.tok,res)) return
  const {feature='g',filetype='rda',dtype='counts',samples,fname}=req.body
  const genes=requestGenes(req.body.genes)
  const allowed={g:['counts','rpkm'],t:['tpm'],e:['counts','rpkm'],j:['counts','rpkm','rp10m'],m:['meta']}
  if (!validSamples(samples) || !validGenes(genes) || typeof feature!=='string' ||
      !Object.hasOwn(allowed,feature) || !allowed[feature].includes(dtype))
    return res.status(400).json({message:'Check the selected samples, feature, assay and genes.'})
  if (typeof fname!=='string' || fname.length>240 || !stagedExport.test('r1/'+fname) ||
      !['rda','csv','csv.gz','tsv','tsv.gz'].includes(filetype) || !fname.endsWith('.'+filetype) ||
      (feature==='m' && filetype==='rda'))
    return res.status(400).json({message:'Use a short file name without slashes or special characters.'})
  const format=filetype==='rda' ? '' : filetype[0]
  db.query('select save_rse($1,$2,1,$3,$4,$5,$6)',[fname,samples,genes,feature,dtype,format],expressionResult(res))
})

app.post('/ulog', async (req, res) => {
  const user=await requirePortalAccess(req.body?.tok,res)
  if (!user) return
  const {action, dtype, dsets, reqtext} = req.body;
  // genotype access records are written with the accepted job in one transaction
  if (action === 'req_geno') return res.status(400).send('Use the genotype request endpoint.');
  try {
    await db.wquery('insert into userlog(login,activity,dtype,dsets,reqtext) values($1,$2,$3,$4,$5)',
      [user, action, dtype || 'rnaseq', Array.isArray(dsets) ? dsets : null, reqtext || null]);
    res.send('OK');
  } catch (err) {
    res.status(500).send({message:'Could not record activity.'});
  }
})

const genotypeSettings = genotypeConfig(process.env.GENOTYPE_CONFIG);
// DEV can keep its queue and permission tiers in a separate PostgreSQL database.
const genotypeDb = genotypeSettings?.database ? new Pool(genotypeSettings.database) : null;
app.use('/gtreq', genotype.routes({
  query: (sql, values) => genotypeDb ? genotypeDb.query(sql, values) : db.wquery(sql, values, null),
  config: genotypeSettings,
  secret: jwt_shh,
  hasPortalAccess: userHasAccess
}))

app.post('/pgdb/plotdl', (req,res)=>{
  const {plotType,samples,feature='g'}=req.body || {}
  const genes=requestGenes(req.body?.genes)
  const limits={age:5,'box-gene':8,'box-region':1}
  if (typeof plotType!=='string' || !Object.hasOwn(limits,plotType) || feature!=='g' ||
      !validSamples(samples) || !validGenes(genes) || !genes.length || genes.length>limits[plotType])
    return res.status(400).json({message:'Check the plot type, samples and gene list.'})
  db.query('select save_plot($1,$2,1,$3,$4)',[plotType,samples,genes,feature],expressionResult(res))
})

function notImplemented(req, res) {
 res.json({ route: req.path, status: "NOT IMPLEMENTED"} ); //just show the request object
}

const qry_rna_dsets=`with dsbr as (select distinct dataset_id as ds_id, p.id as p_id
  FROM exp_rnaseq e, samples s, subjects p
  WHERE e.dropped is not true and e.s_id=s.id and s.subj_id=p.id
    and p.dropped is not true and p.sex is not null and p.race is not null ),
dxc as (select ds_id, dx_id, count(*) as bc from dsbr, subjects p
     where p_id=p.id group by 1,2 order by 1 ),
 dxsum as (select ds_id, array_agg(dx || ':' || bc::text order by dx.id) as dxs,
   sum(bc) as brcount from dxc, dx where dx_id=dx.id group by 1 ),
ac as (select ds_id, case when age<0 then 0 when age<16 then 1  else 2 end as agebin,
     count(*) as bc from dsbr, subjects p where p_id=p.id group by 1,2 order by 1 ),
 asum as (select ds_id, array_agg(case agebin when 0 then 'fetal' when 1 then 'child' else 'adult' end
      || ':' || bc::text order by agebin) as agebins from ac group by 1 order by 1 ),
racec as (select ds_id, race, count(*) as bc from dsbr, subjects p
     where p_id=p.id group by 1,2 order by 1 ),
 racesum as (select ds_id, array_agg(race || ':' || bc::text order by race) as ancestry
   from racec group by 1 )
select d.id, d.name, dxs as "Dx", ancestry as "ancestry", agebins, brcount as "#subjects"
 from dxsum dx, asum a, racesum r, datasets d where d.id=dx.ds_id
   and r.ds_id=d.id and a.ds_id=dx.ds_id and d.active order by d.id`

function queryDatasets(res, dtype) {
  if (dtype && dtype!=='rnaseq') return res.status(400).send('Expected rnaseq.')
  db.query(qry_rna_dsets, [], (err, dbrows)=>{
    if (err) {
      res.status(500).send({ error: err.severity+': '+err.code, message: err.message })
    }
    else {
      res.json(dbrows);
    }
 });
}

function queryDsetList(res, dtype='rnaseq') {
  if (!['rnaseq','dnam','wgs'].includes(dtype)) return res.status(400).send('Unknown experiment type.')
  const dslstqry=`SELECT d.name, case when d.public is true then 1 else 0 end as public,
    d.id, COUNT(*) as num_samples FROM exp_${dtype} x join datasets d on d.id=x.dataset_id
    join samples s on s.id=x.s_id join subjects p on p.id=s.subj_id
    WHERE d.active AND x.dropped is not true AND p.dropped is not true
      AND p.sex is not null AND p.race is not null AND d.dtype=$1
  GROUP BY 3 ORDER BY 3`;
  db.query(dslstqry, [dtype], (err, dbrows)=>{
    if (err) {
      res.status(500).send({ error: err.severity+': '+err.code, message: err.message })
    } else {
     res.json(dbrows);
   }
  });
}


// ----  route with sub-routes/terms
app.get(['/pgdb/:qry/:dtype','/pgdb/:qry'] , (req, res)=> {
    db.clog(`got pg query: ${req.params.qry}`);
    //possible subpages: sel (default), ex, rep
    switch (req.params.qry) {
      case 'dsets': queryDatasets(res, req.params.dtype);
                    break;
      case 'dslist': queryDsetList(res, req.params.dtype);
                     break;
      case 'adl': notImplemented(req, res);//queryDx(res);
                     break;
      case 'dx': notImplemented(req, res);//queryDx(res);
                 break;
      default: res.status(400).send('Invalid Request');
    }
})

const stagedPlot = /^r[0-9a-f]+\/(?:age|box)Plot_n[0-9]+\.json(?:\.gz)?$/;
const stagedExport = /^r[0-9a-f]+\/[\w][\w.() -]*\.(?:rda|(?:csv|tsv)(?:\.gz)?)$/i;
const degradationExport = /^degradation\/(?:Astellas_DG|BrainSeq_Phase1|BrainSeq_Phase2_DLPFC|BrainSeq_Phase2_HIPPO|BrainSeq_Phase3_Caudate)\.degradation\.rda$/;

async function sendDataFile(res, baseDir, relpath, attachment) {
  function sendError(err) {
    if (!err || res.headersSent || res.destroyed) return;
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR' || err.status === 404)
      return res.status(404).send('Requested file does not exist.');
    if (err.code === 'EACCES' || err.code === 'EPERM' || err.status === 403)
      return res.status(403).send('Requested file is not readable.');
    console.error('Portal file download failed:', err.message);
    res.status(500).send('Could not send the requested file.');
  }

  try {
    const base = await fs.promises.realpath(baseDir);
    const expected = path.resolve(base, relpath);
    const file = await fs.promises.realpath(expected);
    const spool = genotypeSettings?.spool;
    // allow only regular files at the expected path inside the authorized root
    if (!file.startsWith(base + path.sep) || file !== expected ||
        (spool && (file === spool || file.startsWith(spool + path.sep))))
      return res.sendStatus(403);
    if (!(await fs.promises.stat(file)).isFile()) return res.sendStatus(404);
    if (attachment) {
      res.set('Cache-Control', 'private, no-store');
      return res.download(file, attachment, sendError);
    }
    if (file.endsWith('.json')) res.setHeader('Content-Type', 'application/json');
    res.sendFile(file, sendError);
  } catch (err) {
    sendError(err);
  }
}

app.get('/rstaging/:fpath', (req, res) => {
  const relpath = req.params.fpath.replace(/\|/g, '/');
  if (!stagedPlot.test(relpath)) return res.sendStatus(403);
  return sendDataFile(res, r_filedir, relpath);
});

async function sendPortalDownload(req, res, baseDir, allowedPath) {
  if (!await requirePortalAccess(req.body?.tok, res)) return;
  const { file, filename } = req.body;
  if (typeof file !== 'string' || !allowedPath.test(file)) return res.sendStatus(403);
  const name = typeof filename === 'string' && /^[\w.() -]+$/.test(filename) ? filename : path.basename(file);
  return sendDataFile(res, baseDir, file, name);
}

app.post('/rstaging', (req, res) => sendPortalDownload(req, res, r_filedir, stagedExport));
app.post('/stdata', (req, res) => sendPortalDownload(req, res, d_filedir, degradationExport));


app.get('/ruthere', (req, res)=> {
    db.clog(' ping /ruthere received')
    res.send("online");
})


app.get('/pgplrinit', (req, res)=> {
  //DEBUG: disable this for now:
  //res.send('nop'); return;
  db.query('select * from r_version()', [], (err, dbrows)=>{
    if (err) {
      //res.status(500).send({ error: err.severity+': '+err.code, message: err.message })
      res.send('error')
    }
    else {
      res.send('pl/r');
    }
 });
  //res.status(400).send('x');
})

// pre-initialize 5 db sessions:
for (let i=0;i<5;i++) {
  db.query('select * from r_version()', [], ()=>1);
}
//adding some fake dummy sub-tabs for the RNASeq entry
const listener=app.listen(app_port, process.env.BDPORTAL_BIND_HOST, () =>
  console.log('listening on port', listener.address().port))
