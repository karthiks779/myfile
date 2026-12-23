const http=require('node:http');
const {readFile}=require('node:fs/promises');
const path=require('node:path');

const host='127.0.0.1';
const port=3000;
const pagePath=path.join(__dirname,'t - Copy.html');
const openRouterPagePath=path.join(__dirname,'J.html');
const openRouterTtsPagePath=path.join(__dirname,'J_copy.html');

function sendJson(response,status,body){
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
}

const server=http.createServer(async(request,response)=>{
  const url=new URL(request.url,'http://localhost');

  if(request.method==='GET'&&
     (url.pathname==='/'||url.pathname==='/J.html'||url.pathname==='/J_copy.html')){
    try{
      const requestedPage=url.pathname==='/J.html'?
        openRouterPagePath:
        url.pathname==='/J_copy.html'?
          openRouterTtsPagePath:
          pagePath;
      const page=await readFile(requestedPage);
      response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      response.end(page);
    }catch(error){
      sendJson(response,500,{error:'Could not load the HTML page: '+error.message});
    }
    return;
  }

  const isOpenRouterRequest=
    request.method==='POST'&&url.pathname==='/api/openrouter-chat';
  const isOllamaRequest=
    request.method==='POST'&&url.pathname==='/api/chat';

  if(!isOpenRouterRequest&&!isOllamaRequest){
    sendJson(response,404,{error:'Not found.'});
    return;
  }

  let body='';

  try{
    for await(const chunk of request){
      body+=chunk;
      if(Buffer.byteLength(body)>100_000){
        sendJson(response,413,{error:'Prompt is too large.'});
        return;
      }
    }

    const input=JSON.parse(body);
    const prompt=typeof input?.prompt==='string'?input.prompt.trim():'';

    if(!prompt){
      sendJson(response,400,{error:'Enter a prompt first.'});
      return;
    }

    if(isOpenRouterRequest){
      const apiKey=process.env.OPENROUTER_API_KEY;

      if(!apiKey){
        sendJson(response,503,{
          error:'OpenRouter is not configured. Set OPENROUTER_API_KEY on the server.'
        });
        return;
      }

      const openRouterResponse=await fetch(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          method:'POST',
          headers:{
            'Content-Type':'application/json',
            'Authorization':`Bearer ${apiKey}`
          },
          body:JSON.stringify({
            model:'deepseek-v4.1-flash-1214',
            messages:[{role:'user',content:prompt}],
            temperature:0.7,
            max_tokens:300
          })
        }
      );
      const openRouterData=await openRouterResponse.json().catch(()=>null);

      if(!openRouterResponse.ok){
        sendJson(response,502,{
          error:openRouterData?.error?.message||
            `OpenRouter returned HTTP ${openRouterResponse.status}.`
        });
        return;
      }

      const reply=openRouterData?.choices?.[0]?.message?.content;

      if(typeof reply!=='string'||!reply.trim()){
        sendJson(response,502,{error:'OpenRouter returned no displayable text.'});
        return;
      }

      sendJson(response,200,{reply:reply.trim()});
      return;
    }

    const ollamaResponse=await fetch('http://127.0.0.1:11434/api/chat',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        model:'qwen2.5-coder:7b',
        messages:[{role:'user',content:prompt}],
        stream:false
      })
    });

    const result=await ollamaResponse.text();

    if(!ollamaResponse.ok){
      sendJson(response,ollamaResponse.status,{
        error:'Ollama returned HTTP '+ollamaResponse.status+
          (result?': '+result:'')
      });
      return;
    }

    response.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
    response.end(result);
  }catch(error){
    const isJsonError=error instanceof SyntaxError;
    sendJson(response,isJsonError?400:502,{
      error:isJsonError?
        'Invalid request sent to the AI server.':
        isOpenRouterRequest?
          'Cannot reach OpenRouter. Check the server network connection and try again.':
          'Cannot reach Ollama at http://127.0.0.1:11434. Start Ollama and make sure qwen2.5-coder:7b is installed.'
    });
  }
});

server.listen(port,host,()=>{
  console.log(`Open http://${host}:${port}`);
});
