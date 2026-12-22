// In-memory stand-in for the parts of GitHub's REST API that github-cloud.mjs uses, with its real refusals.
import {createHash} from 'node:crypto';
export function fakeGithub({isPrivate=true,empty=true,token='github_pat_'+'a'.repeat(82)}={}) {
  const trees=new Map(),commits=new Map(),calls=[];let ref=null;const state={isPrivate,token,write:true,offline:false,beforePatch:null,dropPatchReply:false};
  const sha=x=>createHash('sha1').update(JSON.stringify(x)+Math.random()).digest('hex');
  const commit=(files,parent)=>{const t=sha('t'),c=sha('c');trees.set(t,files);commits.set(c,{tree:t,parent});return c;};
  if(!empty)ref=commit(new Map([['README.md','x']]),null);
  const reply=(status,data,headers={})=>new Response(status===304?null:typeof data==='string'?data:JSON.stringify(data),{status,headers});
  const handle=async(url,{method='GET',headers={},body}={})=>{
    if(state.offline)throw new TypeError('network');
    const u=new URL(url),path=u.pathname,data=body?JSON.parse(body):null;calls.push(method+' '+path);
    if(headers.authorization!=='Bearer '+state.token)return reply(401,{});
    const root='/repos/owner/data';if(path===root)return reply(200,{id:77,private:state.isPrivate,default_branch:'main'});
    if(!path.startsWith(root+'/'))return reply(404,{});
    if(method!=='GET'&&!state.write)return reply(403,{message:'Resource not accessible by personal access token'});
    const rest=path.slice(root.length);
    if(rest==='/git/ref/heads/main'){if(!ref)return reply(409,{});const tag='"'+ref+'"';return headers['if-none-match']===tag?reply(304):reply(200,{object:{sha:ref}},{etag:tag});}
    if(rest.startsWith('/git/commits/')){const c=commits.get(rest.split('/').at(-1));return c?reply(200,{tree:{sha:c.tree}}):reply(404,{});}
    if(rest.startsWith('/contents/')&&method==='GET'){const c=commits.get(u.searchParams.get('ref')),f=c&&trees.get(c.tree).get(decodeURIComponent(rest.slice(10)));return f===undefined?reply(404,{}):reply(200,f);}
    if(rest.startsWith('/contents/')&&method==='PUT'){ref=commit(new Map([[rest.slice(10),Buffer.from(data.content,'base64').toString()]]),null);return reply(201,{commit:{sha:ref,tree:{sha:commits.get(ref).tree}}});}
    if(!ref)return reply(409,{});
    if(rest==='/git/trees'){const files=new Map(trees.get(data.base_tree));for(const e of data.tree){if(e.sha===null){if(!files.has(e.path))return reply(422,{});files.delete(e.path);}else files.set(e.path,e.content);}const t=sha('t');trees.set(t,files);return reply(201,{sha:t});}
    if(rest==='/git/commits'){const c=sha('c');commits.set(c,{tree:data.tree,parent:data.parents[0]});return reply(201,{sha:c});}
    if(rest==='/git/refs/heads/main'&&method==='PATCH'){
      if(state.beforePatch){const run=state.beforePatch;state.beforePatch=null;await run();}
      if(data.force||commits.get(data.sha).parent!==ref)return reply(422,{});ref=data.sha;
      if(state.dropPatchReply){state.dropPatchReply=false;throw new TypeError('network');}
      return reply(200,{object:{sha:ref}});
    }
    return reply(404,{});
  };
  return {handle,state,calls,token,files:()=>ref?trees.get(commits.get(ref).tree):new Map(),records:()=>Object.fromEntries(JSON.parse(ref&&trees.get(commits.get(ref).tree).get('records.json')||'{"records":[]}').records.map(r=>[r.key,r])),
    seed(map){ref=commit(new Map(Object.entries(map)),ref);}};
}
