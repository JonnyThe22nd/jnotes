package com.jonnythe22nd.jnotes;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // eigenes Plugin für die Handschrifterkennung
        registerPlugin(InkPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
