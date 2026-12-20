// Hosting provides the public Firebase client configuration for the current project.
fetch('/__/firebase/init.json',{cache:'no-store'}).then(r=>r.json()).then(config=>{
  const field = document.getElementById('apiKey');
  if (config.projectId === 'altakiosk-8c685' && config.apiKey && !field.value) {
    field.value = config.apiKey;
    document.getElementById('project').open = false;
  }
}).catch(()=>{ /* Manual Web API Key entry remains available. */ });
