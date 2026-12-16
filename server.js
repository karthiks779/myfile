const http=require('node:http');
const {readFile}=require('node:fs/promises');
const path=require('node:path');

const host='127.0.0.1';
const port=3000;
const pagePath=path.join(__dirname,'t - Copy.html');

function sendJson(response,status,body){
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
}

const server=http.createServer(async(request,response)=>{
  const url=new URL(request.url,'http://localhost');

  if(request.method==='GET'&&url.pathname==='/'){
    try{
      const page=await readFile(pagePath);
      response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      response.end(page);
    }catch(error){
      sendJson(response,500,{error:'Could not load the HTML page: '+error.message});
    }
    return;
  }

  if(request.method!=='POST'||url.pathname!=='/api/chat'){
    sendJson(response,404,{error:'Not found.'});
    return;
  }

  let body='';

  try{
    for await(const chunk of request){
      body+=chunk;
      if(body.length>100_000){
        sendJson(response,413,{error:'Prompt is too large.'});
        return;
      }
    }

    const input=JSON.parse(body);
    const prompt=typeof input.prompt==='string'?input.prompt.trim():'';

    if(!prompt){
      sendJson(response,400,{error:'Enter a prompt first.'});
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
        'Invalid request sent to the local AI server.':
        'Cannot reach Ollama at http://127.0.0.1:11434. Start Ollama and make sure qwen2.5-coder:7b is installed.'
    });
  }
});

server.listen(port,host,()=>{
  console.log(`Open http://${host}:${port}`);
});
